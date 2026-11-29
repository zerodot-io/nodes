// SPDX-License-Identifier: AGPL-3.0-only
import { createHmac, timingSafeEqual } from "node:crypto";
import { escape as escapeQuery } from "node:querystring";
import { defineNode, type WebhookContext, type WebhookVerdict } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  CONTENTFUL_MANAGEMENT_CREDENTIAL,
  callContentful,
  callContentfulList,
  contentfulAccess,
} from "./api";
import { CONTENTFUL_ICON } from "./icon";

/** The entity types of a topic, and the actions of each type. Topics are Type.action. */
export const TOPIC_ACTIONS = {
  Asset: ["create", "save", "auto_save", "publish", "unpublish", "archive", "unarchive", "delete"],
  BulkAction: ["create", "execute"],
  BulkContentOperation: ["create", "complete"],
  Comment: ["create", "save", "delete"],
  ContentType: ["create", "save", "publish", "unpublish", "delete"],
  EditorInterface: ["create", "save"],
  Entry: ["create", "save", "auto_save", "publish", "unpublish", "archive", "unarchive", "delete"],
  EnvironmentAlias: ["change_target"],
  Release: ["create", "delete", "save", "archive", "unarchive"],
  ReleaseAction: ["create", "execute"],
  ReleaseAsset: ["save", "auto_save"],
  ReleaseEntry: ["save", "auto_save"],
  ScheduledAction: ["create", "save", "delete", "execute"],
  Task: ["create", "delete", "save"],
  TemplateInstallation: ["complete"],
  Workflow: ["create", "save", "complete"],
} as const satisfies Record<string, readonly string[]>;

/** All topics: each action of each type, each type with any action, and all events. */
export const TOPICS = [
  "*.*",
  ...Object.entries(TOPIC_ACTIONS).flatMap(([type, actions]) => [
    `${type}.*`,
    ...actions.map((action) => `${type}.${action}`),
  ]),
] as [string, ...string[]];

const ACTION_TEXT: Record<string, string> = {
  create: "is created",
  save: "is saved",
  auto_save: "is saved automatically",
  publish: "is published",
  unpublish: "is unpublished",
  archive: "is archived",
  unarchive: "is unarchived",
  delete: "is deleted",
  execute: "is executed",
  complete: "is completed",
  change_target: "gets a new target",
};

const words = (text: string): string =>
  text
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/^./, (letter) => letter.toUpperCase());

const topicLabel = (topic: string): string => {
  if (topic === "*.*") return "All Events";
  const [type = "", action = ""] = topic.split(".");
  return action === "*" ? `${words(type)} Any Event` : `${words(type)} ${words(action)}`;
};

const topicHint = (topic: string): string => {
  if (topic === "*.*") return "Any event of any type. This can be many calls";
  const [type = "", action = ""] = topic.split(".");
  const name = words(type).toLowerCase();
  if (action === "*") return `Any event of the type ${name}`;
  const article = /^[aeiou]/.test(name) ? "An" : "A";
  return `${article} ${name} ${ACTION_TEXT[action] ?? action}`;
};

export const TOPIC_LABELS = Object.fromEntries(TOPICS.map((topic) => [topic, topicLabel(topic)]));
export const TOPIC_HINTS = Object.fromEntries(TOPICS.map((topic) => [topic, topicHint(topic)]));

export const triggerConfig = z.object({
  spaceId: z.string().default("").meta({
    title: "Space ID",
    description:
      "The ID of the space. If empty, the node uses the space ID of the credential. The trigger makes the webhook in this space",
  }),
  environmentId: z.string().default("master").meta({
    title: "Environment ID",
    placeholder: "master",
    description:
      "Only events of this environment start a workflow. Leave it empty for all environments",
  }),
  topics: z.array(z.enum(TOPICS)).min(1).default(["Entry.publish"]).meta({
    title: "Trigger On",
    labels: TOPIC_LABELS,
    hints: TOPIC_HINTS,
  }),
  registerWebhook: z.boolean().default(true).meta({
    title: "Make The Webhook",
    description:
      "Make the webhook in Contentful when the workflow is active, and remove it when the workflow stops. Turn it off if you made the webhook by hand",
  }),
  setSigningSecret: z.boolean().default(true).meta({
    title: "Set The Signing Secret",
    description:
      "Send the signing secret of the credential to Contentful when the workflow starts. A space has one signing secret for all webhooks. Turn it off if you set it by hand",
  }),
});

export type ContentfulTriggerConfig = z.output<typeof triggerConfig>;

/**
 * A request is too old after this time (seconds). The tolerance is the same as in the
 * node-apps-toolkit of Contentful, and the same for a replay.
 */
export const TOLERANCE_SECONDS = 30;
/** A timestamp can be a little in the future, because the clocks of two servers differ. */
export const FUTURE_SKEW_MS = 5_000;

/**
 * The value of a header. The SDK types do not say that the keys are lowercase, so this
 * looks for the name in any case.
 */
export function headerOf(headers: Record<string, string>, name: string): string | undefined {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) return value;
  }
  return undefined;
}

/**
 * The path as the toolkit of Contentful writes it: the query is escaped with `querystring.escape`,
 * and the whole text is encoded with `encodeURI`.
 */
export function normalizedPath(uri: string): string {
  const [pathname = "", search] = uri.split("?");
  return encodeURI(search ? `${pathname}?${escapeQuery(search)}` : pathname);
}

/**
 * The canonical request of Contentful: the method, the path, the signed headers, and the body,
 * with a new line between. The signed headers are `name:value` pairs with semicolons between, in
 * the order of `x-contentful-signed-headers`. A name is in lowercase.
 */
export function canonicalRequest(request: {
  method: string;
  path: string;
  headers: Record<string, string>;
  rawBody: string;
}): string | undefined {
  const list = headerOf(request.headers, "x-contentful-signed-headers");
  if (list === undefined) return undefined;
  // The toolkit of Contentful signs the headers in sorted order.
  const names = list
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean)
    .sort((a, b) => (a > b ? 1 : -1));
  const signed: string[] = [];
  for (const name of names) {
    const value = headerOf(request.headers, name);
    if (value === undefined) return undefined;
    signed.push(`${name}:${value.trim()}`);
  }
  return [
    request.method.toUpperCase(),
    normalizedPath(request.path),
    signed.join(";"),
    request.rawBody,
  ].join("\n");
}

/** The HMAC-SHA256 of the canonical request, as hexadecimal text. */
export function contentfulSignature(secret: string, canonical: string): string {
  return createHmac("sha256", secret).update(canonical).digest("hex");
}

/**
 * Checks the signature of a request. The header `x-contentful-timestamp` (milliseconds) must be
 * in the signed headers, and must be inside the tolerance. `now` is in milliseconds.
 */
export function verifyContentfulRequest(
  secret: string,
  request: { method: string; path: string; headers: Record<string, string>; rawBody?: string },
  now: number = Date.now(),
  toleranceSeconds: number = TOLERANCE_SECONDS,
): boolean {
  // Without the raw body, the signature cannot be checked.
  if (request.rawBody === undefined) return false;
  const signature = headerOf(request.headers, "x-contentful-signature");
  const timestamp = headerOf(request.headers, "x-contentful-timestamp");
  const signedList = headerOf(request.headers, "x-contentful-signed-headers");
  if (!signature || !timestamp || !signedList || !/^\d+$/.test(timestamp)) return false;
  // A timestamp that the signature does not cover can be changed to replay a request.
  const signedNames = signedList.split(",").map((name) => name.trim().toLowerCase());
  if (!signedNames.includes("x-contentful-timestamp")) return false;
  const age = now - Number(timestamp);
  if (age >= toleranceSeconds * 1000 || age < -FUTURE_SKEW_MS) return false;
  const canonical = canonicalRequest({
    method: request.method,
    path: request.path,
    headers: request.headers,
    rawBody: request.rawBody,
  });
  if (canonical === undefined) return false;
  const wanted = Buffer.from(contentfulSignature(secret, canonical));
  const given = Buffer.from(signature.trim().toLowerCase());
  return given.byteLength === wanted.byteLength && timingSafeEqual(given, wanted);
}

/** How many idempotency keys the node remembers. The oldest key goes first when the set is full. */
export const SEEN_LIMIT = 10_000;
/** The SDK does not remove duplicate events, so the node does it. Key -> end of memory (ms). */
const seen = new Map<string, number>();

/** True if the key came in the last two tolerance windows. If not, the node remembers it. */
export function isDuplicateEvent(key: string, now: number = Date.now()): boolean {
  for (const [entry, until] of seen) {
    if (until > now) break; // Entries are in time order, so the rest are still valid.
    seen.delete(entry);
  }
  const until = seen.get(key);
  if (until !== undefined && until > now) return true;
  seen.delete(key);
  seen.set(key, now + 2 * TOLERANCE_SECONDS * 1000);
  while (seen.size > SEEN_LIMIT) {
    const oldest = seen.keys().next().value;
    if (oldest === undefined) break;
    seen.delete(oldest);
  }
  return false;
}

/** For tests. */
export const clearSeenEvents = (): void => seen.clear();

/** True if a topic like `Entry.publish` is in the list. A list item can have `*` for a part. */
export function topicMatches(patterns: readonly string[], topic: string): boolean {
  const [type, action] = topic.toLowerCase().split(".");
  return patterns.some((pattern) => {
    const [patternType, patternAction] = pattern.toLowerCase().split(".");
    return (
      (patternType === "*" || patternType === type) &&
      (patternAction === "*" || patternAction === action)
    );
  });
}

const sysId = (data: Record<string, unknown>, key: string): string | null => {
  const sys = data.sys as Record<string, { sys?: { id?: unknown } } | undefined> | undefined;
  const id = sys?.[key]?.sys?.id;
  return typeof id === "string" ? id : null;
};

/** Decides about a request that has a valid signature. */
export function checkContentfulEvent(
  config: ContentfulTriggerConfig,
  headers: Record<string, string>,
  rawBody: string,
): WebhookVerdict {
  let data: unknown;
  try {
    data = JSON.parse(rawBody);
  } catch {
    return { verdict: "ignore" };
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return { verdict: "ignore" };
  }
  const header = headerOf(headers, "x-contentful-topic");
  if (!header) return { verdict: "ignore" };
  // The header is `ContentManagement.Entry.publish`. The topic of the config is `Entry.publish`.
  const topic = header.trim().replace(/^ContentManagement\./i, "");
  if (!topicMatches(config.topics, topic)) return { verdict: "ignore" };
  const entity = data as Record<string, unknown>;
  const environmentId = sysId(entity, "environment");
  const wantedEnvironment = config.environmentId.trim();
  if (wantedEnvironment && environmentId !== null && environmentId !== wantedEnvironment) {
    return { verdict: "ignore" };
  }
  return {
    verdict: "accept",
    input: {
      topic,
      webhookName: headerOf(headers, "x-contentful-webhook-name") ?? null,
      idempotencyKey: headerOf(headers, "x-contentful-idempotency-key") ?? null,
      spaceId: sysId(entity, "space"),
      environmentId,
      // The entry, the asset, or another entity. For a delete or an unpublish, it has only `sys`.
      data: entity,
    },
  };
}

/** The path and the query of the webhook address. Contentful signs them. */
export function pathOf(url: string): string {
  const address = new URL(url);
  return `${address.pathname}${address.search}`;
}

const TIMEOUT_MS = 15_000;

/** The webhook that `activate` made at Contentful. */
type HookState = { spaceId: string; webhookId: string };

type Hook = { sys?: { id?: string }; url?: string };
type Access = ReturnType<typeof contentfulAccess>;
type Options = { signal: AbortSignal; timeoutMs: number };

const idOf = (value: string | undefined, what: string): string => {
  const text = (value ?? "").trim();
  if (!/^[A-Za-z0-9_.-]{1,64}$/.test(text) || /^\.+$/.test(text)) {
    throw new Error(`The trigger needs a valid "${what}"`);
  }
  return text;
};

/** The secret of the signing check. Contentful wants 64 characters of this set. */
const SECRET_FORMAT = /^[0-9a-zA-Z+/=_-]{64}$/;

async function deleteHook(
  access: Access,
  spaceId: string,
  webhookId: string,
  options: Options,
): Promise<void> {
  try {
    await callContentful(
      access,
      {
        method: "DELETE",
        path: `/spaces/${spaceId}/webhook_definitions/${idOf(webhookId, "webhookId")}`,
      },
      options,
    );
  } catch (error) {
    if (!/\(404\)/.test(String(error))) throw error;
  }
}

/** Removes each webhook of the space that has this address. */
async function removeHooks(
  access: Access,
  spaceId: string,
  url: string,
  options: Options,
): Promise<void> {
  const hooks = (await callContentfulList(
    access,
    { method: "GET", path: `/spaces/${spaceId}/webhook_definitions` },
    null,
    options,
  )) as Hook[];
  for (const hook of hooks) {
    if (hook.url === url && hook.sys?.id) await deleteHook(access, spaceId, hook.sys.id, options);
  }
}

export default defineNode({
  type: "trigger.contentful",
  label: "Contentful Trigger",
  description:
    "Start the workflow when an entry, an asset, or a content type changes in Contentful",
  category: "trigger",
  app: "Contentful",
  icon: "Database01Icon",
  iconUrl: CONTENTFUL_ICON,
  config: triggerConfig,
  defaultConfig: {
    spaceId: "",
    environmentId: "master",
    topics: ["Entry.publish"],
    registerWebhook: true,
    setSigningSecret: true,
  },
  credentialTypes: [CONTENTFUL_MANAGEMENT_CREDENTIAL],
  ports: { in: [], out: ["out"] },
  subtitle: (config) =>
    Array.isArray(config.topics) ? `Topics: ${config.topics.join(", ")}` : undefined,
  // The input has the keys topic, webhookName, idempotencyKey, spaceId, environmentId, and data.
  run: ({ input }) => ({ port: "out", data: input }),
  webhook: {
    async receive({ config: raw, credential, request, url }) {
      let secret: string | undefined;
      try {
        secret = contentfulAccess(credential, "management").signingSecret;
      } catch {
        return { verdict: "forbidden", status: 401 };
      }
      // Without the signing secret, the trigger cannot check a request, so it refuses all.
      if (
        !secret ||
        !verifyContentfulRequest(secret, {
          method: request.method,
          path: pathOf(url),
          headers: request.headers,
          rawBody: request.rawBody,
        })
      ) {
        return { verdict: "forbidden", status: 401 };
      }
      const verdict = checkContentfulEvent(
        triggerConfig.parse(raw),
        request.headers,
        request.rawBody ?? "",
      );
      // Remember only the events that start a workflow. A replay inside the window is ignored.
      if (verdict.verdict === "accept") {
        const key = headerOf(request.headers, "x-contentful-idempotency-key");
        if (key && isDuplicateEvent(key)) return { verdict: "ignore" };
      }
      return verdict;
    },

    /**
     * Makes the webhook at Contentful. A webhook with this address is removed first. The signing
     * secret of the credential is set for the space, because Contentful signs with it.
     */
    async activate({ config: raw, credential, url, signal }: WebhookContext) {
      const config = triggerConfig.parse(raw);
      if (!config.registerWebhook) return null;
      const access = contentfulAccess(credential, "management");
      const spaceId = idOf(config.spaceId || access.spaceId, "spaceId");
      const options = { signal, timeoutMs: TIMEOUT_MS };
      if (!access.signingSecret) {
        throw new Error('The credential has no "webhookSigningSecret". The trigger needs it');
      }
      if (config.setSigningSecret) {
        if (!SECRET_FORMAT.test(access.signingSecret)) {
          throw new Error("The signing secret must have 64 characters: letters, digits, + / = _ -");
        }
        await callContentful(
          access,
          {
            method: "PUT",
            path: `/spaces/${spaceId}/webhook_settings/signing_secret`,
            body: { value: access.signingSecret },
          },
          options,
        );
      }
      await removeHooks(access, spaceId, url, options);
      const environmentId = config.environmentId.trim();
      const answer = await callContentful(
        access,
        {
          method: "POST",
          path: `/spaces/${spaceId}/webhook_definitions`,
          body: {
            name: "zerodot",
            url,
            topics: config.topics,
            ...(environmentId
              ? {
                  filters: [{ equals: [{ doc: "sys.environment.sys.id" }, environmentId] }],
                }
              : {}),
          },
        },
        options,
      );
      const hook = answer as Hook;
      if (!hook.sys?.id) throw new Error("Contentful did not give the ID of the webhook");
      return { spaceId, webhookId: hook.sys.id } satisfies HookState;
    },

    /** Removes the webhook. A webhook that is gone already is fine. The signing secret stays. */
    async deactivate({ config: raw, credential, url, state, signal }: WebhookContext) {
      const config = triggerConfig.parse(raw);
      if (!config.registerWebhook) return null;
      const access = contentfulAccess(credential, "management");
      const options = { signal, timeoutMs: TIMEOUT_MS };
      const saved = state as HookState | null | undefined;
      if (saved?.webhookId) {
        await deleteHook(access, idOf(saved.spaceId, "spaceId"), saved.webhookId, options);
      } else {
        await removeHooks(access, idOf(config.spaceId || access.spaceId, "spaceId"), url, options);
      }
      return null;
    },
  },
});
