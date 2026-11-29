// SPDX-License-Identifier: AGPL-3.0-only
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  defineNode,
  type WebhookContext,
  type WebhookRequest,
  type WebhookVerdict,
} from "@zerodot/node-sdk";
import { z } from "zod";
import { callWoo, callWooObject, WOOCOMMERCE_CREDENTIAL, type WooAccess, wooAccess } from "./api";
import { WOOCOMMERCE_ICON } from "./icon";

const TIMEOUT_MS = 15_000;
/** The most pages of webhooks that the trigger reads. */
const MAX_PAGES = 20;

export const EVENTS = [
  "coupon.created",
  "coupon.deleted",
  "coupon.updated",
  "customer.created",
  "customer.deleted",
  "customer.updated",
  "order.created",
  "order.deleted",
  "order.updated",
  "product.created",
  "product.deleted",
  "product.updated",
] as const;

export const triggerConfig = z.object({
  event: z
    .enum(EVENTS)
    .default("order.created")
    .meta({
      title: "Event",
      description: "Determines which resource events the webhook is triggered for",
      labels: Object.fromEntries(EVENTS.map((name) => [name, name])),
    }),
});

export type WooCommerceTriggerConfig = z.output<typeof triggerConfig>;

/** The value of a header. The name is not case sensitive. */
function header(headers: Record<string, string>, name: string): string | undefined {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) return value;
  }
  return undefined;
}

/** The signature of WooCommerce: the base64 HMAC-SHA256 of the raw body, with the secret as key. */
export function wooSignature(secret: string, rawBody: string): string {
  return createHmac("sha256", secret).update(rawBody).digest("base64");
}

/** True when the signature header is the signature of the body. */
export function verifyWooSignature(
  secret: string,
  rawBody: string,
  given: string | undefined,
): boolean {
  if (!given) return false;
  const wanted = Buffer.from(wooSignature(secret, rawBody));
  const actual = Buffer.from(given.trim());
  return actual.byteLength === wanted.byteLength && timingSafeEqual(actual, wanted);
}

const ignored = (): WebhookVerdict => ({
  verdict: "ignore",
  response: { status: 200, body: { ok: true } },
});

/** The body of an event: parsed JSON, or the text of the raw body. */
function bodyOf(request: Pick<WebhookRequest, "body" | "rawBody">): unknown {
  if (request.body !== undefined && request.body !== null && request.body !== "") {
    return request.body;
  }
  try {
    return JSON.parse(request.rawBody ?? "null");
  } catch {
    return null;
  }
}

/**
 * Decides about a request. WooCommerce signs each event with the secret of the webhook. A
 * request with no webhook ID (the ping of a new webhook) gets status 200 and starts no run.
 */
export function checkWooEvent(
  config: WooCommerceTriggerConfig,
  secret: string,
  request: Pick<WebhookRequest, "method" | "headers" | "body" | "rawBody">,
): WebhookVerdict {
  if (request.method.toUpperCase() !== "POST") return ignored();
  const signature = header(request.headers, "x-wc-webhook-signature");
  if (header(request.headers, "x-wc-webhook-id") === undefined && signature === undefined) {
    return ignored();
  }
  if (
    typeof request.rawBody !== "string" ||
    !verifyWooSignature(secret, request.rawBody, signature)
  ) {
    return { verdict: "forbidden", status: 401 };
  }
  // The address of the trigger has one event. An event of another topic is not for this trigger.
  const topic = header(request.headers, "x-wc-webhook-topic");
  if (topic !== undefined && topic !== config.event) return ignored();
  return { verdict: "accept", input: bodyOf(request) };
}

type HookState = { webhookId: number; secret: string };
type Options = { signal: AbortSignal; timeoutMs: number };

/** A webhook of the store, as far as the trigger needs it. */
type StoreHook = { id?: number; delivery_url?: string; topic?: string };

async function deleteHook(access: WooAccess, webhookId: number | string, options: Options) {
  try {
    await callWoo(
      access,
      {
        method: "DELETE",
        path: `/webhooks/${encodeURIComponent(String(webhookId))}`,
        query: { force: true },
      },
      options,
    );
  } catch (error) {
    if (!/\(404\)/.test(String(error))) throw error;
  }
}

/** Removes each webhook of the store that has this address and this event. */
async function removeHooks(access: WooAccess, url: string, event: string, options: Options) {
  // Collect the IDs of all pages first. A delete during the read would move the pages.
  const ids: number[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const answer = await callWoo(
      access,
      { method: "GET", path: "/webhooks", query: { per_page: 100, page } },
      options,
    );
    if (!Array.isArray(answer) || answer.length === 0) break;
    for (const hook of answer as StoreHook[]) {
      if (hook.delivery_url === url && hook.topic === event && hook.id !== undefined) {
        ids.push(hook.id);
      }
    }
    if (answer.length < 100) break;
  }
  for (const id of ids) await deleteHook(access, id, options);
}

export default defineNode({
  type: "trigger.woocommerce",
  label: "WooCommerce Trigger",
  description: "Start the workflow when a coupon, customer, order, or product changes",
  category: "trigger",
  app: "WooCommerce",
  icon: "ShoppingCart01Icon",
  iconUrl: WOOCOMMERCE_ICON,
  config: triggerConfig,
  defaultConfig: { event: "order.created" },
  // The credential makes and removes the webhook in the store.
  credentialTypes: [WOOCOMMERCE_CREDENTIAL],
  ports: { in: [], out: ["out"] },
  subtitle: (config) => (typeof config.event === "string" ? config.event : undefined),
  // The input is the body of the event: the coupon, customer, order, or product.
  run: ({ input }) => ({ port: "out", data: input }),
  webhook: {
    async receive({ config: raw, state, request }) {
      // The secret was made at activation and saved in the state of the trigger.
      const secret = (state as Partial<HookState> | null | undefined)?.secret;
      if (typeof secret !== "string" || secret === "") return { verdict: "forbidden", status: 401 };
      return checkWooEvent(triggerConfig.parse(raw), secret, request);
    },

    /** Makes the webhook in the store. A webhook with this address and event is removed first. */
    async activate({ config: raw, credential, url, signal }: WebhookContext) {
      const config = triggerConfig.parse(raw);
      const access = wooAccess(credential);
      const options = { signal, timeoutMs: TIMEOUT_MS };
      await removeHooks(access, url, config.event, options);
      const secret = randomBytes(32).toString("hex");
      const hook = await callWooObject(
        access,
        {
          method: "POST",
          path: "/webhooks",
          body: { delivery_url: url, topic: config.event, secret },
        },
        options,
      );
      if (typeof hook.id !== "number") {
        throw new Error("WooCommerce did not give the ID of the webhook");
      }
      return { webhookId: hook.id, secret } satisfies HookState;
    },

    /** Removes the webhook. A webhook that is gone already is fine. */
    async deactivate({ config: raw, credential, url, state, signal }: WebhookContext) {
      const access = wooAccess(credential);
      const options = { signal, timeoutMs: TIMEOUT_MS };
      const saved = state as HookState | null | undefined;
      if (saved?.webhookId !== undefined) {
        await deleteHook(access, saved.webhookId, options);
      } else {
        await removeHooks(access, url, triggerConfig.parse(raw).event, options);
      }
      return null;
    },
  },
  webhookTest: {
    hint: "A test run makes a webhook in the store for the test address. Change a coupon, customer, order, or product of the event to send it",
  },
});
