// SPDX-License-Identifier: AGPL-3.0-only
import { createHmac, timingSafeEqual } from "node:crypto";
import { defineNode, type WebhookContext, type WebhookVerdict } from "@zerodot/node-sdk";
import { z } from "zod";
import { BEEHIIV_CREDENTIAL, beehiivAccess, callBeehiiv } from "./api";
import { BEEHIIV_ICON } from "./icon";

/** The event types of the beehiiv API. */
export const EVENT_TYPES = [
  "*",
  "subscription.created",
  "subscription.confirmed",
  "subscription.deleted",
  "subscription.upgraded",
  "subscription.downgraded",
  "subscription.paused",
  "subscription.resumed",
  "subscription.tier.created",
  "subscription.tier.deleted",
  "subscription.tier.paused",
  "subscription.tier.resumed",
  "post.sent",
  "post.updated",
  "post.scheduled",
  "newsletter_list_subscription.subscribed",
  "newsletter_list_subscription.unsubscribed",
  "newsletter_list_subscription.paused",
  "newsletter_list_subscription.resumed",
  "survey.response_submitted",
  "podcasts.episode.published",
  "podcasts.episode.updated",
  "podcasts.episode.archived",
  "podcasts.episode.deleted",
  "podcasts.private_feed.activated",
  "podcasts.private_feed.access_revoked",
  "podcasts.private_feed.deactivated",
] as const;

export const triggerConfig = z.object({
  publicationId: z.string().default("").meta({
    title: "Publication ID",
    placeholder: "pub_…",
    description:
      "The ID of the publication. It starts with pub_. The trigger makes the webhook for this publication",
  }),
  events: z
    .array(z.enum(EVENT_TYPES))
    .min(1)
    .default(["subscription.created"])
    .meta({
      title: "Trigger On",
      labels: {
        "*": "All Events",
        "subscription.created": "Subscription Created",
        "subscription.confirmed": "Subscription Confirmed",
        "subscription.deleted": "Subscription Deleted",
        "subscription.upgraded": "Subscription Upgraded",
        "subscription.downgraded": "Subscription Downgraded",
        "subscription.paused": "Subscription Paused",
        "subscription.resumed": "Subscription Resumed",
        "subscription.tier.created": "Subscription Tier Added",
        "subscription.tier.deleted": "Subscription Tier Removed",
        "subscription.tier.paused": "Subscription Tier Paused",
        "subscription.tier.resumed": "Subscription Tier Resumed",
        "post.sent": "Post Sent",
        "post.updated": "Post Updated",
        "post.scheduled": "Post Scheduled",
        "newsletter_list_subscription.subscribed": "List Subscribed",
        "newsletter_list_subscription.unsubscribed": "List Unsubscribed",
        "newsletter_list_subscription.paused": "List Paused",
        "newsletter_list_subscription.resumed": "List Resumed",
        "survey.response_submitted": "Survey Response Submitted",
        "podcasts.episode.published": "Podcast Episode Published",
        "podcasts.episode.updated": "Podcast Episode Updated",
        "podcasts.episode.archived": "Podcast Episode Archived",
        "podcasts.episode.deleted": "Podcast Episode Deleted",
        "podcasts.private_feed.activated": "Private Feed Activated",
        "podcasts.private_feed.access_revoked": "Private Feed Access Revoked",
        "podcasts.private_feed.deactivated": "Private Feed Deactivated",
      },
      hints: {
        "*": "All events that beehiiv sends to this address",
        "subscription.created": "A new subscription exists",
        "subscription.confirmed": "A subscriber confirmed the email address",
        "subscription.deleted": "A subscription was deleted",
        "subscription.upgraded": "A subscription moved to a premium tier",
        "subscription.downgraded": "A subscription moved to the free tier",
        "subscription.paused": "A subscription was paused",
        "subscription.resumed": "A paused subscription started again",
        "subscription.tier.created": "A subscription got a premium tier",
        "subscription.tier.deleted": "A subscription lost a premium tier",
        "subscription.tier.paused": "A premium tier of a subscription was paused",
        "subscription.tier.resumed": "A paused premium tier of a subscription started again",
        "post.sent": "A post was sent",
        "post.updated": "A post changed",
        "post.scheduled": "A post was scheduled",
        "newsletter_list_subscription.subscribed": "A subscriber joined a newsletter list",
        "newsletter_list_subscription.unsubscribed": "A subscriber left a newsletter list",
        "newsletter_list_subscription.paused": "A subscriber paused a newsletter list",
        "newsletter_list_subscription.resumed":
          "A subscriber started a paused newsletter list again",
        "survey.response_submitted": "A subscriber answered a survey",
        "podcasts.episode.published": "A podcast episode was published",
        "podcasts.episode.updated": "A podcast episode changed",
        "podcasts.episode.archived": "A podcast episode was archived",
        "podcasts.episode.deleted": "A podcast episode was deleted",
        "podcasts.private_feed.activated": "A private podcast feed was turned on",
        "podcasts.private_feed.access_revoked": "Access to a private podcast feed was removed",
        "podcasts.private_feed.deactivated": "A private podcast feed was turned off",
      },
    }),
  registerWebhook: z.boolean().default(true).meta({
    title: "Make The Webhook",
    description:
      "Make the webhook in beehiiv when the workflow is active, and remove it when the workflow stops. Turn it off if you made the webhook by hand",
  }),
});

export type BeehiivTriggerConfig = z.output<typeof triggerConfig>;

const ALL_EVENTS = EVENT_TYPES.filter((event) => event !== "*");

/** Svix asks for a tolerance of 5 minutes. A request with an older timestamp can be a replay. */
export const TOLERANCE_SECONDS = 300;

/** The Base64 HMAC-SHA256 of `id.timestamp.body`. The key is the Base64 part of `whsec_…`. */
export function svixSignature(
  secret: string,
  messageId: string,
  timestamp: string,
  payload: string,
): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  return createHmac("sha256", key).update(`${messageId}.${timestamp}.${payload}`).digest("base64");
}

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
 * Checks the signature of a request. The `svix-signature` header has one or more `v1,<signature>`
 * values with spaces between. One must match, and the timestamp must be inside the tolerance.
 * `now` is in milliseconds.
 */
export function verifyBeehiivRequest(
  secret: string,
  request: { headers: Record<string, string>; rawBody?: string },
  now: number = Date.now(),
  toleranceSeconds: number = TOLERANCE_SECONDS,
): boolean {
  // Without the raw body, the signature cannot be checked.
  if (request.rawBody === undefined) return false;
  const messageId = headerOf(request.headers, "svix-id");
  const timestamp = headerOf(request.headers, "svix-timestamp");
  const header = headerOf(request.headers, "svix-signature");
  if (!messageId || !timestamp || !header || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > toleranceSeconds) return false;
  const wanted = Buffer.from(svixSignature(secret, messageId, timestamp, request.rawBody));
  return header.split(" ").some((part) => {
    const [version, signature] = part.trim().split(",");
    if (version !== "v1" || !signature) return false;
    const given = Buffer.from(signature);
    return given.byteLength === wanted.byteLength && timingSafeEqual(given, wanted);
  });
}

/** How many message IDs the node remembers. The oldest ID goes first when the set is full. */
export const SEEN_LIMIT = 10_000;
/** The SDK does not remove duplicate events, so the node does it. ID -> end of memory (ms). */
const seen = new Map<string, number>();

/** True if the message ID came in the last two tolerance windows. If not, the node remembers it. */
export function isDuplicateEvent(messageId: string, now: number = Date.now()): boolean {
  for (const [key, until] of seen) {
    if (until > now) break; // Entries are in time order, so the rest are still valid.
    seen.delete(key);
  }
  const until = seen.get(messageId);
  if (until !== undefined && until > now) return true;
  seen.delete(messageId);
  seen.set(messageId, now + 2 * TOLERANCE_SECONDS * 1000);
  while (seen.size > SEEN_LIMIT) {
    const oldest = seen.keys().next().value;
    if (oldest === undefined) break;
    seen.delete(oldest);
  }
  return false;
}

/** For tests. */
export const clearSeenEvents = (): void => seen.clear();

/** Decides about a request that has a valid signature. */
export function checkBeehiivEvent(config: BeehiivTriggerConfig, rawBody: string): WebhookVerdict {
  let event: unknown;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return { verdict: "ignore" };
  }
  if (typeof event !== "object" || event === null) return { verdict: "ignore" };
  const {
    uid,
    event_type: type,
    event_timestamp: timestamp,
    data,
  } = event as Record<string, unknown>;
  if (typeof type !== "string") return { verdict: "ignore" };
  if (!config.events.includes("*") && !(config.events as readonly string[]).includes(type)) {
    return { verdict: "ignore" };
  }
  return {
    verdict: "accept",
    input: {
      uid: typeof uid === "string" ? uid : null,
      type,
      timestamp: typeof timestamp === "number" ? timestamp : null,
      // The object of the event, such as the subscription or the post.
      data: data ?? null,
    },
  };
}

const TIMEOUT_MS = 15_000;

/** The webhook that `activate` made at beehiiv. */
type HookState = { publicationId: string; webhookId: string };

type Hook = { id?: string; url?: string };
type Access = ReturnType<typeof beehiivAccess>;
type Options = { signal: AbortSignal; timeoutMs: number };

const idOf = (value: string, what: string): string => {
  const text = value.trim();
  if (!/^[A-Za-z0-9_-]{3,100}$/.test(text)) throw new Error(`The trigger needs a valid "${what}"`);
  return text;
};

async function deleteHook(
  access: Access,
  publicationId: string,
  webhookId: string,
  options: Options,
): Promise<void> {
  try {
    await callBeehiiv(
      access,
      {
        method: "DELETE",
        path: `/publications/${publicationId}/webhooks/${idOf(webhookId, "webhookId")}`,
      },
      options,
    );
  } catch (error) {
    if (!/\(404\)/.test(String(error))) throw error;
  }
}

/** Removes each webhook of the publication that has this address. */
async function removeHooks(
  access: Access,
  publicationId: string,
  url: string,
  options: Options,
): Promise<void> {
  const answer = await callBeehiiv(
    access,
    { method: "GET", path: `/publications/${publicationId}/webhooks`, query: { limit: 100 } },
    options,
  );
  const hooks = Array.isArray(answer.data) ? (answer.data as Hook[]) : [];
  for (const hook of hooks) {
    if (hook.url === url && hook.id) await deleteHook(access, publicationId, hook.id, options);
  }
}

export default defineNode({
  type: "trigger.beehiiv",
  label: "beehiiv Trigger",
  description: "Start the workflow when a subscription, a post, or a survey changes in beehiiv",
  category: "trigger",
  app: "beehiiv",
  icon: "Mail01Icon",
  iconUrl: BEEHIIV_ICON,
  config: triggerConfig,
  defaultConfig: { publicationId: "", events: ["subscription.created"], registerWebhook: true },
  credentialTypes: [BEEHIIV_CREDENTIAL],
  ports: { in: [], out: ["out"] },
  subtitle: (config) =>
    Array.isArray(config.events) ? `Events: ${config.events.join(", ")}` : undefined,
  // The input has the keys uid, type, timestamp, and data. `data` depends on the event.
  run: ({ input }) => ({ port: "out", data: input }),
  webhook: {
    async receive({ config: raw, credential, request }) {
      let secret: string | undefined;
      try {
        secret = beehiivAccess(credential).webhookSecret;
      } catch {
        return { verdict: "forbidden", status: 401 };
      }
      // beehiiv does not give the signing secret in the API, so the credential must have it.
      if (!secret || !verifyBeehiivRequest(secret, request)) {
        return { verdict: "forbidden", status: 401 };
      }
      const verdict = checkBeehiivEvent(triggerConfig.parse(raw), request.rawBody ?? "");
      // Remember only the events that start a workflow. A replay inside the window is ignored.
      if (verdict.verdict === "accept") {
        const messageId = headerOf(request.headers, "svix-id");
        if (messageId && isDuplicateEvent(messageId)) return { verdict: "ignore" };
      }
      return verdict;
    },

    /**
     * Makes the webhook at beehiiv. A webhook with this address is removed first. The signing
     * secret is in Settings > Webhooks of beehiiv. Put it in the credential.
     */
    async activate({ config: raw, credential, url, signal }: WebhookContext) {
      const config = triggerConfig.parse(raw);
      if (!config.registerWebhook) return null;
      const access = beehiivAccess(credential);
      const publicationId = idOf(config.publicationId, "publicationId");
      const options = { signal, timeoutMs: TIMEOUT_MS };
      await removeHooks(access, publicationId, url, options);
      const answer = await callBeehiiv(
        access,
        {
          method: "POST",
          path: `/publications/${publicationId}/webhooks`,
          body: {
            url,
            event_types: config.events.includes("*") ? ALL_EVENTS : config.events,
            description: "zerodot",
          },
        },
        options,
      );
      const hook = answer.data as Hook | undefined;
      if (!hook?.id) throw new Error("beehiiv did not give the ID of the webhook");
      return { publicationId, webhookId: hook.id } satisfies HookState;
    },

    /** Removes the webhook. A webhook that is gone already is fine. */
    async deactivate({ config: raw, credential, url, state, signal }: WebhookContext) {
      const config = triggerConfig.parse(raw);
      if (!config.registerWebhook) return null;
      const access = beehiivAccess(credential);
      const options = { signal, timeoutMs: TIMEOUT_MS };
      const saved = state as HookState | null | undefined;
      if (saved?.webhookId) {
        await deleteHook(
          access,
          idOf(saved.publicationId, "publicationId"),
          saved.webhookId,
          options,
        );
      } else {
        await removeHooks(access, idOf(config.publicationId, "publicationId"), url, options);
      }
      return null;
    },
  },
});
