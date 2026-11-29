// SPDX-License-Identifier: AGPL-3.0-only
import { isRecord, readBinary } from "@zerodot/node-sdk";
import type { PostizRequest } from "./api";
import type { PostizConfig } from "./config";

const seg = encodeURIComponent;

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`"${name}" is needed to ${operation}`);
  }
  return typeof value === "string" ? (value.trim() as T) : value;
};

const compact = (body: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(body).filter(([, value]) => value !== undefined && value !== ""),
  );

/** A JSON value from text. Text that is not JSON stays text. */
const looseJson = (value: string): unknown => {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

/** A JSON object from a field. Empty text gives `undefined`. */
export function jsonObjectOf(
  raw: string | undefined,
  field: string,
): Record<string, unknown> | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(`"${field}" must be valid JSON`);
  }
  if (!isRecord(parsed)) throw new Error(`"${field}" must be a JSON object`);
  return parsed;
}

type ImageList = NonNullable<PostizConfig["attachments"]>;

/** The media of a post. Empty optional fields do not go to the API. */
export function mediaOf(list: ImageList | undefined): Record<string, unknown>[] {
  return (list?.imageItem ?? []).map((item) =>
    compact({
      id: item.id,
      path: item.path,
      alt: item.alt,
      thumbnailTimestamp: item.thumbnailTimestamp,
    }),
  );
}

type PostEntry = NonNullable<NonNullable<PostizConfig["posts"]>["post"]>[number];
type SettingEntry = NonNullable<NonNullable<PostEntry["settings"]>["setting"]>[number];

function settingValue(setting: SettingEntry): unknown {
  switch (setting.valueType) {
    case "number":
      return setting.numberValue ?? 0;
    case "boolean":
      return setting.booleanValue ?? false;
    case "json":
      return looseJson(setting.jsonValue ?? "");
    default:
      return setting.stringValue ?? "";
  }
}

/** The `settings` object of a post, from the list of keys and values. */
export function settingsOf(entry: PostEntry): Record<string, unknown> {
  const settings: Record<string, unknown> = {};
  for (const setting of entry.settings?.setting ?? []) {
    const key = setting.key.trim();
    if (key) settings[key] = settingValue(setting);
  }
  return settings;
}

/** The list `posts` of the create call. */
export function postsOf(c: PostizConfig): Record<string, unknown>[] {
  return (c.posts?.post ?? []).map((entry) => ({
    integration: { id: need(entry.integrationId, "integrationId", "create a post") },
    value: (entry.value?.contentItem ?? []).map((item) => ({
      content: item.content,
      ...(item.id?.trim() ? { id: item.id.trim() } : {}),
      image: mediaOf(item.image),
    })),
    ...(entry.group?.trim() ? { group: entry.group.trim() } : {}),
    settings: settingsOf(entry),
  }));
}

/** Text with commas between, as a list. */
const listOf = (text: string | undefined): string[] =>
  (text ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

type Parameters = NonNullable<PostizConfig["customParameters"]>;

/** Pairs of key and value as an object. With `parse` a JSON value becomes JSON. */
function pairsOf(list: Parameters | undefined, parse: boolean): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const { key, value } of list?.parameter ?? []) {
    if (key.trim()) result[key.trim()] = parse ? looseJson(value) : value;
  }
  return result;
}

/** The `data` of a tool call. The API wants text values. */
function toolDataOf(raw: string | undefined): Record<string, string> | undefined {
  const object = jsonObjectOf(raw, "triggerData");
  if (!object) return undefined;
  return Object.fromEntries(
    Object.entries(object).map(([key, value]) => [
      key,
      typeof value === "string" ? value : JSON.stringify(value),
    ]),
  );
}

/** The API call for one operation, without the network. The input has the binary data. */
export function buildRequest(c: PostizConfig, input?: unknown): PostizRequest {
  const op = `${c.resource}.${c.operation}`;
  const post = () => `/posts/${seg(need(c.postId, "postId", op))}`;
  const channel = () => seg(need(c.integrationId, "integrationId", op));

  switch (op) {
    case "post.create": {
      const posts = postsOf(c);
      if (c.type !== "draft" && posts.length === 0) {
        throw new Error('"posts" needs at least one post, unless the type is Draft');
      }
      return {
        method: "POST",
        path: "/posts",
        body: {
          type: c.type,
          shortLink: c.shortLink,
          date: c.date?.trim() || new Date().toISOString(),
          tags: (c.tags?.tag ?? []).map(({ value, label }) => ({ value, label })),
          ...(c.order?.trim() ? { order: c.order.trim() } : {}),
          ...(c.interval === undefined ? {} : { inter: c.interval }),
          posts,
        },
      };
    }
    case "post.getAll":
      return {
        method: "GET",
        path: "/posts",
        query: {
          startDate: need(c.startDate, "startDate", op),
          endDate: need(c.endDate, "endDate", op),
          customer: c.customer?.trim(),
        },
      };
    case "post.delete":
      return { method: "DELETE", path: post() };
    case "post.deleteByGroup":
      return { method: "DELETE", path: `/posts/group/${seg(need(c.group, "group", op))}` };
    case "post.getMissingContent":
      return { method: "GET", path: `${post()}/missing` };
    case "post.updateReleaseId":
      return {
        method: "PUT",
        path: `${post()}/release-id`,
        body: { releaseId: need(c.releaseId, "releaseId", op) },
      };
    case "post.changeStatus":
      return { method: "PUT", path: `${post()}/status`, body: { status: c.status } };
    case "post.updateSettings":
      return {
        method: "PUT",
        path: `${post()}/settings`,
        body: { settings: need(jsonObjectOf(c.postSettings, "postSettings"), "postSettings", op) },
      };
    case "post.updateAttachments":
      return {
        method: "PUT",
        path: `${post()}/attachments`,
        body: { attachments: mediaOf(c.attachments) },
      };

    case "channel.getAll":
      return { method: "GET", path: "/integrations", query: { group: c.customer?.trim() } };
    case "channel.delete":
      return { method: "DELETE", path: `/integrations/${channel()}` };
    case "channel.getOAuthUrl":
      return {
        method: "GET",
        path: `/social/${seg(need(c.integration, "integration", op))}`,
        query: { refresh: c.refresh?.trim() },
      };
    case "channel.createConnectLink":
      return {
        method: "POST",
        path: "/integrations/connect",
        body: compact({
          integration: need(c.integration, "integration", op),
          redirectUrl: c.redirectUrl?.trim(),
        }),
      };
    case "channel.getSettings":
      return { method: "GET", path: `/integration-settings/${channel()}` };
    case "channel.triggerTool": {
      const data = toolDataOf(c.triggerData);
      return {
        method: "POST",
        path: `/integration-trigger/${channel()}`,
        body: { methodName: need(c.methodName, "methodName", op), ...(data ? { data } : {}) },
      };
    }
    case "channel.checkConnection":
      return { method: "GET", path: "/is-connected" };
    case "channel.getAccount":
      return { method: "GET", path: "/me" };
    case "channel.findSlot":
      return { method: "GET", path: `/find-slot/${channel()}` };

    case "group.getAll":
      return { method: "GET", path: "/groups" };

    case "analytics.getPlatform":
      return {
        method: "GET",
        path: `/analytics/${channel()}`,
        query: { date: c.lookbackDays },
      };
    case "analytics.getPost":
      return {
        method: "GET",
        path: `/analytics/post/${seg(need(c.postId, "postId", op))}`,
        query: { date: c.lookbackDays },
      };

    case "notification.getAll":
      // The API counts pages from 0. The node counts from 1.
      return { method: "GET", path: "/notifications", query: { page: c.page - 1 } };

    case "media.uploadFile": {
      const file = readBinary(input, need(c.binaryProperty, "binaryProperty", op));
      return {
        method: "POST",
        path: "/upload",
        upload: {
          file: {
            name: file.fileName || "file",
            mimeType: file.mimeType || "application/octet-stream",
            data: file.data,
          },
          fields: { adjust: String(c.adjust) },
        },
      };
    }
    case "media.uploadFromUrl":
      return {
        method: "POST",
        path: "/upload-from-url",
        body: { url: need(c.url, "url", op), adjust: c.adjust },
      };
    case "media.getStatus":
      return { method: "GET", path: `/media/${seg(need(c.mediaId, "mediaId", op))}/status` };
    case "media.getAll":
      return { method: "GET", path: "/media", query: { page: c.page, search: c.search?.trim() } };

    case "video.generate":
      return {
        method: "POST",
        path: "/generate-video",
        body: {
          type: need(c.videoType, "videoType", op),
          output: c.output,
          customParams: pairsOf(c.customParameters, true),
        },
      };
    case "video.runFunction": {
      const params = pairsOf(c.additionalParameters, false);
      return {
        method: "POST",
        path: "/video/function",
        body: {
          functionName: need(c.functionName, "functionName", op),
          identifier: need(c.identifier, "identifier", op),
          ...(Object.keys(params).length > 0 ? { params } : {}),
        },
      };
    }

    case "clipping.create": {
      const integrations = listOf(c.clipIntegrations);
      return {
        method: "POST",
        path: "/clipping",
        body: {
          url: need(c.url, "url", op),
          ...(integrations.length > 0 ? { integrations } : {}),
          clips: c.clipCount,
          fit: c.clipFit,
        },
      };
    }
    case "clipping.get":
      return { method: "GET", path: `/clipping/${seg(need(c.clippingId, "clippingId", op))}` };
    case "clipping.getAll":
      return { method: "GET", path: "/clipping", query: { page: c.page } };

    default:
      throw new Error(`"${c.operation}" is not an operation of "${c.resource}"`);
  }
}
