// SPDX-License-Identifier: AGPL-3.0-only
import { createHmac, timingSafeEqual } from "node:crypto";
import { defineNode, type WebhookContext, type WebhookVerdict } from "@zerodot/node-sdk";
import { z } from "zod";
import { callGhost, GHOST_ADMIN_CREDENTIAL, ghostAccess } from "./api";
import { EVENTS, WEBHOOK_EVENTS } from "./config";
import { GHOST_ICON } from "./icon";

export const EVENT_TYPES = WEBHOOK_EVENTS.map((event) => event[0]);

export const triggerConfig = z.object({
  events: z
    .array(z.enum(EVENTS.values))
    .min(1)
    .default(["post.published"])
    .meta({ title: "Trigger On", ...EVENTS.meta }),
  registerWebhook: z.boolean().default(true).meta({
    title: "Make The Webhooks",
    description:
      "Make the webhooks in Ghost when the workflow is active, and remove them when the workflow stops. Turn it off if you made the webhooks by hand",
  }),
});

export type GhostTriggerConfig = z.output<typeof triggerConfig>;

/** The signature is valid for 5 minutes. A request with an older timestamp can be a replay. */
export const TOLERANCE_SECONDS = 300;

/** The hex HMAC-SHA256 of the body followed by the timestamp. The key is the secret. */
export function ghostSignature(secret: string, body: string, timestamp: string): string {
  return createHmac("sha256", secret).update(`${body}${timestamp}`).digest("hex");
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
 * Checks the signature of a request. The `X-Ghost-Signature` header has the form
 * `sha256=<hex>, t=<timestamp in milliseconds>`. The timestamp must be inside the tolerance.
 * `now` is in milliseconds.
 */
export function verifyGhostRequest(
  secret: string,
  request: { headers: Record<string, string>; rawBody?: string },
  now: number = Date.now(),
  toleranceSeconds: number = TOLERANCE_SECONDS,
): boolean {
  // Without the raw body, the signature cannot be checked.
  if (request.rawBody === undefined) return false;
  const header = headerOf(request.headers, "x-ghost-signature");
  if (!header) return false;
  let signature: string | undefined;
  let timestamp: string | undefined;
  for (const part of header.split(",")) {
    const [name, value] = part.trim().split("=");
    if (name === "sha256") signature = value;
    if (name === "t") timestamp = value;
  }
  if (!signature || !timestamp || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(now - Number(timestamp)) > toleranceSeconds * 1000) return false;
  const wanted = Buffer.from(ghostSignature(secret, request.rawBody, timestamp));
  const given = Buffer.from(signature);
  return given.byteLength === wanted.byteLength && timingSafeEqual(given, wanted);
}

/** The address of one webhook. The event is in the query, because Ghost does not send it. */
export function targetOf(url: string, event: string): string {
  const target = new URL(url);
  target.searchParams.set("event", event);
  return target.toString();
}

/** The event of a request: the `event` value of the query. */
export function eventOf(query: Record<string, unknown> | undefined): string | undefined {
  const value = query?.event;
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" ? first : undefined;
}

/** Decides about a request that has a valid signature, or that needs none. */
export function checkGhostEvent(
  config: GhostTriggerConfig,
  event: string | undefined,
  rawBody: string,
): WebhookVerdict {
  if (!event || !(config.events as readonly string[]).includes(event)) {
    return { verdict: "ignore" };
  }
  let data: unknown = null;
  if (rawBody.trim() !== "") {
    try {
      data = JSON.parse(rawBody);
    } catch {
      return { verdict: "ignore" };
    }
  }
  return { verdict: "accept", input: { event, data } };
}

const TIMEOUT_MS = 15_000;

/** The webhooks that `activate` made at Ghost. */
type HookState = { webhookIds: string[] };

type Access = ReturnType<typeof ghostAccess>;
type Options = { signal: AbortSignal; timeoutMs: number };

const idOf = (value: string): string => {
  const text = value.trim();
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(text))
    throw new Error('The trigger needs a valid "webhookId"');
  return text;
};

async function deleteHook(access: Access, webhookId: string, options: Options): Promise<void> {
  try {
    await callGhost(access, { method: "DELETE", path: `/webhooks/${idOf(webhookId)}/` }, options);
  } catch (error) {
    if (!/\(404\)/.test(String(error))) throw error;
  }
}

export default defineNode({
  type: "trigger.ghost",
  label: "Ghost Trigger",
  description: "Start the workflow when a post, a page, a tag, or a member changes in Ghost",
  category: "trigger",
  app: "Ghost",
  icon: "Edit02Icon",
  iconUrl: GHOST_ICON,
  config: triggerConfig,
  defaultConfig: { events: ["post.published"], registerWebhook: true },
  credentialTypes: [GHOST_ADMIN_CREDENTIAL],
  ports: { in: [], out: ["out"] },
  subtitle: (config) =>
    Array.isArray(config.events) ? `Events: ${config.events.join(", ")}` : undefined,
  // The input has the keys `event` and `data`. `data` is the body that Ghost sent.
  run: ({ input }) => ({ port: "out", data: input }),
  webhook: {
    async receive({ config: raw, credential, request }) {
      let secret: string | undefined;
      try {
        const access = ghostAccess(credential, "admin");
        secret = access.kind === "admin" ? access.webhookSecret : undefined;
      } catch {
        return { verdict: "forbidden", status: 401 };
      }
      // Without the secret, the trigger cannot check a request, so it refuses all of them.
      if (!secret || !verifyGhostRequest(secret, request)) {
        return { verdict: "forbidden", status: 401 };
      }
      return checkGhostEvent(
        triggerConfig.parse(raw),
        eventOf(request.query as Record<string, unknown> | undefined),
        request.rawBody ?? "",
      );
    },

    /**
     * Makes one webhook for each event. Ghost has no call to list webhooks, so the node keeps
     * the IDs. The secret of the credential is set on each webhook.
     */
    async activate({ config: raw, credential, url, signal }: WebhookContext) {
      const config = triggerConfig.parse(raw);
      if (!config.registerWebhook) return null;
      const access = ghostAccess(credential, "admin");
      const secret = access.kind === "admin" ? access.webhookSecret : undefined;
      if (!secret) {
        throw new Error(
          'The trigger needs a "webhookSecret" in the credential. Ghost signs each request with it',
        );
      }
      const options = { signal, timeoutMs: TIMEOUT_MS };
      const webhookIds: string[] = [];
      try {
        for (const event of config.events) {
          const answer = await callGhost(
            access,
            {
              method: "POST",
              path: "/webhooks/",
              body: {
                webhooks: [
                  {
                    event,
                    target_url: targetOf(url, event),
                    name: `zerodot ${event}`,
                    secret,
                  },
                ],
              },
            },
            options,
          );
          const hooks = answer.webhooks as { id?: string }[] | undefined;
          const hookId = hooks?.[0]?.id;
          if (!hookId) throw new Error("Ghost did not give the ID of the webhook");
          webhookIds.push(hookId);
        }
      } catch (error) {
        // Do not leave half of the webhooks. The workflow is not active.
        for (const hookId of webhookIds) await deleteHook(access, hookId, options).catch(() => {});
        throw error;
      }
      return { webhookIds } satisfies HookState;
    },

    /** Removes the webhooks. A webhook that is gone already is fine. */
    async deactivate({ config: raw, credential, state, signal }: WebhookContext) {
      const config = triggerConfig.parse(raw);
      if (!config.registerWebhook) return null;
      const access = ghostAccess(credential, "admin");
      const options = { signal, timeoutMs: TIMEOUT_MS };
      const saved = state as HookState | null | undefined;
      for (const hookId of saved?.webhookIds ?? []) await deleteHook(access, hookId, options);
      return null;
    },
  },
});
