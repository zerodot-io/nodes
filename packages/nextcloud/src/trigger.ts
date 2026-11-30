// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, POLL_MAX_ITEMS, type PollItem } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  type DavItem,
  NEXTCLOUD_API_CREDENTIAL,
  NEXTCLOUD_OAUTH2_CREDENTIAL,
  nextcloudAccess,
  resolveUserId,
} from "./api";
import { AUTHENTICATION } from "./config";
import { NEXTCLOUD_ICON } from "./icon";
import { propfindFiles } from "./request";

const TIMEOUT_MS = 30_000;
/** Cap stored cursor entries so large instances do not bloat workflow state. */
const CURSOR_LIMIT = 5000;

export const EVENTS = ["fileCreated", "fileChanged"] as const;
export type NextcloudTriggerEvent = (typeof EVENTS)[number];

export const triggerConfig = z.object({
  authentication: z
    .enum(AUTHENTICATION)
    .default("api")
    .meta({
      title: "Authentication",
      labels: { api: "User Name & App Password", oAuth2: "OAuth2" },
      hints: {
        api: "Connect with a Nextcloud user name and app password",
        oAuth2: "Sign in through Nextcloud OAuth 2.0",
      },
    }),
  event: z
    .enum(EVENTS)
    .default("fileCreated")
    .meta({
      title: "Event",
      labels: {
        fileCreated: "File Created",
        fileChanged: "File Created or Changed",
      },
      hints: {
        fileCreated: "A new file or folder appears",
        fileChanged: "A file or folder is created or modified",
      },
    }),
  folderPath: z.string().optional().meta({
    title: "Folder Path",
    placeholder: "/Uploads",
    description: "Folder path to watch. Leave empty to watch the root folder",
  }),
  recursive: z.boolean().default(false).meta({
    title: "Include Subfolders",
    description: "Also watch files and folders inside subfolders",
  }),
  fileTypes: z
    .enum(["any", "files", "folders"])
    .default("any")
    .meta({
      title: "Type",
      labels: { any: "Files and Folders", files: "Files", folders: "Folders" },
    }),
  intervalSeconds: z.number().int().min(15).max(86_400).default(60).meta({
    title: "Check every (seconds)",
  }),
});

export type NextcloudTriggerConfig = z.output<typeof triggerConfig>;

type TriggerCursor = {
  seen: Record<string, string>;
};

const itemIdentity = (item: DavItem): string => item.id || item.path;
const itemVersion = (item: DavItem): string => item.etag || item.lastModified || "1";

const modifiedMs = (item: DavItem): number => {
  const parsed = Date.parse(item.lastModified);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Filters WebDAV items according to the trigger's `fileTypes` option. */
export function filterTriggerItems(
  items: DavItem[],
  fileTypes: NextcloudTriggerConfig["fileTypes"],
): DavItem[] {
  if (fileTypes === "files") return items.filter((item) => item.type === "file");
  if (fileTypes === "folders") return items.filter((item) => item.type === "folder");
  return items;
}

/** Builds a bounded cursor snapshot of known item IDs and ETags. */
export function buildCursor(items: DavItem[], previous: Record<string, string>): TriggerCursor {
  const merged: Record<string, string> = { ...previous };
  for (const item of items) {
    merged[itemIdentity(item)] = itemVersion(item);
  }
  const keys = Object.keys(merged);
  if (keys.length <= CURSOR_LIMIT) return { seen: merged };
  const trimmed: Record<string, string> = {};
  for (const key of keys.slice(keys.length - CURSOR_LIMIT)) {
    const val = merged[key];
    if (val !== undefined) trimmed[key] = val;
  }
  return { seen: trimmed };
}

function parseCursor(cursor: unknown): Record<string, string> {
  if (typeof cursor !== "object" || cursor === null || Array.isArray(cursor)) return {};
  const raw = (cursor as { seen?: unknown }).seen;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (typeof val === "string") out[key] = val;
  }
  return out;
}

/** Computes new or changed poll items (oldest first) and the updated cursor. */
export function diffTriggerItems(
  event: NextcloudTriggerEvent,
  items: DavItem[],
  previousSeen: Record<string, string>,
): { pollItems: PollItem[]; cursor: TriggerCursor } {
  const sorted = [...items].sort((a, b) => modifiedMs(a) - modifiedMs(b));
  const changed: DavItem[] = [];

  for (const item of sorted) {
    const id = itemIdentity(item);
    const version = itemVersion(item);
    const prevVersion = previousSeen[id];
    if (prevVersion === undefined) {
      changed.push(item);
    } else if (event === "fileChanged" && prevVersion !== version) {
      changed.push(item);
    }
  }

  const emitted = changed.slice(0, POLL_MAX_ITEMS);
  const pollItems: PollItem[] = emitted.map((item) => {
    const id = itemIdentity(item);
    const version = itemVersion(item);
    return {
      key: event === "fileCreated" ? id : `${id}:${version}`,
      data: item,
    };
  });

  // Only advance the cursor for items actually emitted so remaining items fire next tick.
  return {
    pollItems,
    cursor: buildCursor(emitted, previousSeen),
  };
}

export default defineNode({
  type: "trigger.nextcloud",
  label: "On Nextcloud file change",
  description:
    "Poll a Nextcloud folder and start a workflow when a file or folder is created or changed",
  category: "trigger",
  app: "Nextcloud",
  icon: "CloudServerIcon",
  iconUrl: NEXTCLOUD_ICON,
  config: triggerConfig,
  defaultConfig: {
    authentication: "api",
    event: "fileCreated",
    folderPath: "",
    recursive: false,
    fileTypes: "any",
    intervalSeconds: 60,
  },
  credentialTypes: [NEXTCLOUD_API_CREDENTIAL, NEXTCLOUD_OAUTH2_CREDENTIAL],
  credentialRules: {
    [NEXTCLOUD_API_CREDENTIAL]: { showWhen: { authentication: ["api"] } },
    [NEXTCLOUD_OAUTH2_CREDENTIAL]: { showWhen: { authentication: ["oAuth2"] } },
  },
  ports: { in: [], out: ["out"] },
  subtitle: (cfg) => (typeof cfg.event === "string" ? cfg.event : undefined),
  run: ({ input }) => ({ port: "out", data: input }),
  async poll({ config: cfg, credential, cursor, firstPoll, signal }) {
    const options = { signal, timeoutMs: TIMEOUT_MS };
    const access = nextcloudAccess(credential);
    const userId = await resolveUserId(access, options);
    const depth = cfg.recursive ? "infinity" : "1";
    const listed = await propfindFiles(access, userId, cfg.folderPath, depth, options);
    const items = filterTriggerItems(listed, cfg.fileTypes);

    if (firstPoll) {
      return { items: [], cursor: buildCursor(items, {}) };
    }

    const previousSeen = parseCursor(cursor);
    const { pollItems, cursor: nextCursor } = diffTriggerItems(cfg.event, items, previousSeen);
    return { items: pollItems, cursor: nextCursor };
  },
});
