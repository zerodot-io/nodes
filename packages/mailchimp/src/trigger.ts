// SPDX-License-Identifier: AGPL-3.0-only
import {
  defineNode,
  type WebhookContext,
  type WebhookRequest,
  type WebhookVerdict,
} from "@zerodot/node-sdk";
import { z } from "zod";
import { callMailchimp, MAILCHIMP_CREDENTIAL, mailchimpAccess } from "./api";
import { MAILCHIMP_ICON } from "./icon";

const TIMEOUT_MS = 15_000;

export const EVENT_TYPES = [
  "subscribe",
  "unsubscribe",
  "profile",
  "cleaned",
  "upemail",
  "campaign",
] as const;
export const SOURCES = ["user", "admin", "api"] as const;

export const triggerConfig = z.object({
  list: z.string().min(1).meta({
    title: "List ID",
    description: "The ID of the audience. See Audience, Settings, Audience name and defaults",
  }),
  events: z
    .array(z.enum(EVENT_TYPES))
    .min(1)
    .default(["subscribe"])
    .meta({
      title: "Events",
      labels: {
        subscribe: "Subscribe",
        unsubscribe: "Unsubscribe",
        profile: "Profile Updated",
        cleaned: "Cleaned",
        upemail: "Email Address Changed",
        campaign: "Campaign Sent",
      },
      hints: {
        subscribe: "Someone subscribed to the audience",
        unsubscribe: "Someone unsubscribed from the audience",
        profile: "A member changed the profile",
        cleaned: "Mailchimp removed an address that bounced",
        upemail: "A member changed the email address",
        campaign: "A campaign was sent or canceled",
      },
    }),
  sources: z
    .array(z.enum(SOURCES))
    .min(1)
    .default([...SOURCES])
    .meta({
      title: "Sources",
      labels: { user: "By a Subscriber", admin: "By an Admin", api: "By the API" },
      hints: {
        user: "A subscriber made the change",
        admin: "An admin of the account made the change",
        api: "A call to the API made the change",
      },
    }),
});

export type MailchimpTriggerConfig = z.output<typeof triggerConfig>;

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** A key such as `data[merges][FNAME]` as the path `["data", "merges", "FNAME"]`. */
export function keyPath(key: string): string[] {
  const start = key.indexOf("[");
  if (start < 0) return [key];
  const path = [key.slice(0, start)];
  for (const match of key.slice(start).matchAll(/\[([^\]]*)\]/g)) path.push(match[1] ?? "");
  return path;
}

/** An object with the keys 0, 1, 2, and so on becomes an array. */
function arrays(value: unknown): unknown {
  if (typeof value !== "object" || value === null) return value;
  const entries = Object.entries(value).map(([key, item]) => [key, arrays(item)] as const);
  const isIndex = entries.length > 0 && entries.every(([key], at) => key === String(at));
  return isIndex ? entries.map(([, item]) => item) : Object.fromEntries(entries);
}

/**
 * Parses a form body with bracket keys into nested JSON. `data[merges][FNAME]=Ada` gives
 * `{ data: { merges: { FNAME: "Ada" } } }`. Keys 0, 1, 2 give an array.
 */
export function parseForm(rawBody: string): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const [key, value] of new URLSearchParams(rawBody)) {
    const path = keyPath(key);
    if (path.some((part) => UNSAFE_KEYS.has(part))) continue;
    let node = root;
    path.forEach((part, at) => {
      if (at === path.length - 1) {
        node[part] = value;
        return;
      }
      const next = node[part];
      if (typeof next === "object" && next !== null) {
        node = next as Record<string, unknown>;
      } else {
        const made: Record<string, unknown> = {};
        node[part] = made;
        node = made;
      }
    });
  }
  return arrays(root) as Record<string, unknown>;
}

/** The text of a field, or null. */
const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

/** Decides about a request. Mailchimp has no signature: the secret address is the check. */
export function checkMailchimpEvent(
  config: MailchimpTriggerConfig,
  request: Pick<WebhookRequest, "method" | "rawBody" | "body">,
): WebhookVerdict {
  // Mailchimp sends a GET to check the address when a webhook is made. It must get status 200.
  if (request.method.toUpperCase() !== "POST") {
    return { verdict: "ignore", response: { status: 200, body: { ok: true } } };
  }
  const parsed = request.rawBody
    ? parseForm(request.rawBody)
    : typeof request.body === "object" && request.body !== null
      ? (request.body as Record<string, unknown>)
      : {};
  const type = text(parsed.type);
  if (!type || !(config.events as readonly string[]).includes(type)) {
    return { verdict: "ignore", response: { status: 200, body: { ok: true } } };
  }
  const data = (
    typeof parsed.data === "object" && parsed.data !== null ? parsed.data : {}
  ) as Record<string, unknown>;
  // Each event has the audience in `list_id`. An event for another audience is not for this trigger.
  const listId = text(data.list_id);
  if (listId !== null && listId !== config.list.trim()) {
    return { verdict: "ignore", response: { status: 200, body: { ok: true } } };
  }
  return {
    verdict: "accept",
    input: { type, firedAt: text(parsed.fired_at), data },
  };
}

type HookState = { listId: string; hookId: string };
type Access = ReturnType<typeof mailchimpAccess>;
type Options = { signal: AbortSignal; timeoutMs: number };

async function deleteHook(access: Access, listId: string, hookId: string, options: Options) {
  try {
    await callMailchimp(
      access,
      {
        method: "DELETE",
        path: `/lists/${encodeURIComponent(listId)}/webhooks/${encodeURIComponent(hookId)}`,
      },
      options,
    );
  } catch (error) {
    if (!/\(404\)/.test(String(error))) throw error;
  }
}

/** Removes each webhook of the audience that has this address. */
async function removeHooks(access: Access, listId: string, url: string, options: Options) {
  const answer = await callMailchimp(
    access,
    { method: "GET", path: `/lists/${encodeURIComponent(listId)}/webhooks` },
    options,
  );
  const hooks = Array.isArray(answer.webhooks) ? answer.webhooks : [];
  for (const hook of hooks as { id?: string; url?: string }[]) {
    if (hook.url === url && hook.id) await deleteHook(access, listId, hook.id, options);
  }
}

export default defineNode({
  type: "trigger.mailchimp",
  label: "Mailchimp Trigger",
  description:
    "Start the workflow when someone subscribes, unsubscribes, or changes a profile, or when a campaign is sent",
  category: "trigger",
  app: "Mailchimp",
  icon: "Mail01Icon",
  iconUrl: MAILCHIMP_ICON,
  config: triggerConfig,
  defaultConfig: { list: "", events: ["subscribe"], sources: [...SOURCES] },
  // The credential makes and removes the webhook at Mailchimp.
  credentialTypes: [MAILCHIMP_CREDENTIAL],
  ports: { in: [], out: ["out"] },
  subtitle: (config) =>
    Array.isArray(config.events) && config.events.length > 0 ? config.events.join(", ") : undefined,
  // The input is { type, firedAt, data }. `data` depends on the event, and has nested objects such as `merges`.
  run: ({ input }) => ({ port: "out", data: input }),
  webhook: {
    async receive({ config: raw, request }) {
      return checkMailchimpEvent(triggerConfig.parse(raw), request);
    },

    /** Makes the webhook at Mailchimp. A webhook with this address is removed first. */
    async activate({ config: raw, credential, url, signal }: WebhookContext) {
      const config = triggerConfig.parse(raw);
      const access = mailchimpAccess(credential);
      const options = { signal, timeoutMs: TIMEOUT_MS };
      const listId = config.list.trim();
      await removeHooks(access, listId, url, options);
      const hook = await callMailchimp(
        access,
        {
          method: "POST",
          path: `/lists/${encodeURIComponent(listId)}/webhooks`,
          body: {
            url,
            events: Object.fromEntries(
              EVENT_TYPES.map((name) => [name, config.events.includes(name)]),
            ),
            sources: Object.fromEntries(
              SOURCES.map((name) => [name, config.sources.includes(name)]),
            ),
          },
        },
        options,
      );
      if (typeof hook.id !== "string")
        throw new Error("Mailchimp did not give the ID of the webhook");
      return { listId, hookId: hook.id } satisfies HookState;
    },

    /** Removes the webhook. A webhook that is gone already is fine. */
    async deactivate({ config: raw, credential, url, state, signal }: WebhookContext) {
      const access = mailchimpAccess(credential);
      const options = { signal, timeoutMs: TIMEOUT_MS };
      const saved = state as HookState | null | undefined;
      if (saved?.hookId) {
        await deleteHook(access, saved.listId, saved.hookId, options);
      } else {
        const listId = triggerConfig.parse(raw).list.trim();
        await removeHooks(access, listId, url, options);
      }
      return null;
    },
  },
  webhookTest: {
    hint: "A test run makes a webhook at Mailchimp for the test address. Subscribe a test address to the audience to send an event",
  },
});
