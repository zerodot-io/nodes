// SPDX-License-Identifier: AGPL-3.0-only
import { createHmac, timingSafeEqual } from "node:crypto";
import { defineNode, type WebhookContext, type WebhookRequest } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  callShopify,
  SHOPIFY_ACCESS_TOKEN_CREDENTIAL,
  SHOPIFY_API_KEY_CREDENTIAL,
  SHOPIFY_OAUTH2_CREDENTIAL,
  ShopifyError,
  shopifyAccess,
} from "./api";
import { AUTHENTICATION } from "./config";
import { SHOPIFY_ICON } from "./icon";

const TIMEOUT_MS = 15_000;

/** The topics of the webhooks, with the names that the editor shows. */
export const TOPICS = {
  "app/uninstalled": "App Uninstalled",
  "carts/create": "Cart Created",
  "carts/update": "Cart Updated",
  "checkouts/create": "Checkout Created",
  "checkouts/delete": "Checkout Delete",
  "checkouts/update": "Checkout Update",
  "collections/create": "Collection Created",
  "collections/delete": "Collection Deleted",
  "collection_listings/add": "Collection Listings Added",
  "collection_listings/remove": "Collection Listings Removed",
  "collection_listings/update": "Collection Listings Updated",
  "collections/update": "Collection Updated",
  "customers/create": "Customer Created",
  "customers/delete": "Customer Deleted",
  "customers/disable": "Customer Disabled",
  "customers/enable": "Customer Enabled",
  "customer_groups/create": "Customer Groups Created",
  "customer_groups/delete": "Customer Groups Deleted",
  "customer_groups/update": "Customer Groups Updated",
  "customers/update": "Customer Updated",
  "draft_orders/create": "Draft Orders Created",
  "draft_orders/delete": "Draft Orders Deleted",
  "draft_orders/update": "Draft Orders Updated",
  "fulfillments/create": "Fulfillment Created",
  "fulfillment_events/create": "Fulfillment Events Created",
  "fulfillment_events/delete": "Fulfillment Events Deleted",
  "fulfillments/update": "Fulfillment Updated",
  "inventory_items/create": "Inventory Items Created",
  "inventory_items/delete": "Inventory Items Deleted",
  "inventory_items/update": "Inventory Items Updated",
  "inventory_levels/connect": "Inventory Levels Connected",
  "inventory_levels/disconnect": "Inventory Levels Disconnected",
  "inventory_levels/update": "Inventory Levels Updated",
  "locales/create": "Locale Created",
  "locales/update": "Locale Updated",
  "locations/create": "Location Created",
  "locations/delete": "Location Deleted",
  "locations/update": "Location Updated",
  "orders/cancelled": "Order Cancelled",
  "orders/create": "Order Created",
  "orders/fulfilled": "Order Fulfilled",
  "orders/paid": "Order Paid",
  "orders/partially_fulfilled": "Order Partially Fulfilled",
  "order_transactions/create": "Order Transactions Created",
  "orders/updated": "Order Updated",
  "orders/delete": "Orders Deleted",
  "products/create": "Product Created",
  "products/delete": "Product Deleted",
  "product_listings/add": "Product Listings Added",
  "product_listings/remove": "Product Listings Removed",
  "product_listings/update": "Product Listings Updated",
  "products/update": "Product Updated",
  "refunds/create": "Refund Created",
  "shop/update": "Shop Updated",
  "tender_transactions/create": "Tender Transactions Created",
  "themes/create": "Theme Created",
  "themes/delete": "Theme Deleted",
  "themes/publish": "Theme Published",
  "themes/update": "Theme Updated",
} as const;

export type Topic = keyof typeof TOPICS;
const TOPIC_NAMES = Object.keys(TOPICS) as [Topic, ...Topic[]];

export const triggerConfig = z.object({
  authentication: z
    .enum(AUTHENTICATION)
    .default("accessToken")
    .meta({
      title: "Authentication",
      labels: { accessToken: "Access Token", oAuth2: "OAuth2", apiKey: "API Key" },
      hints: {
        accessToken: "The access token of a custom app",
        oAuth2: "Sign in with a Shopify shop",
        apiKey: "The API key and password of a private app",
      },
    }),
  topic: z.enum(TOPIC_NAMES).default("orders/create").meta({
    title: "Trigger On",
    description: "The event that starts the workflow",
    labels: TOPICS,
  }),
});

export type ShopifyTriggerConfig = z.output<typeof triggerConfig>;

const headerOf = (headers: Record<string, string>, name: string): string | undefined => {
  const found = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  return found?.[1];
};

/** The base64 HMAC-SHA256 of the raw body, with the secret as key. Shopify sends it as a header. */
export function shopifySignature(secret: string, rawBody: string): string {
  return createHmac("sha256", secret).update(rawBody).digest("base64");
}

/** Checks the `X-Shopify-Hmac-Sha256` header. Without a secret or a raw body, it is not valid. */
export function signatureValid(
  secret: string,
  rawBody: string | undefined,
  given: string | undefined,
): boolean {
  if (!secret || rawBody === undefined || !given) return false;
  const wanted = Buffer.from(shopifySignature(secret, rawBody));
  const got = Buffer.from(given);
  return got.byteLength === wanted.byteLength && timingSafeEqual(got, wanted);
}

/** Decides about a request. The signature, the topic, and the shop headers must be right. */
export function checkShopifyEvent(
  config: ShopifyTriggerConfig,
  secret: string,
  request: Pick<WebhookRequest, "headers" | "rawBody" | "body">,
  expectedShop?: string,
) {
  const topic = headerOf(request.headers, "x-shopify-topic");
  const given = headerOf(request.headers, "x-shopify-hmac-sha256");
  const shop = headerOf(request.headers, "x-shopify-shop-domain");
  const version = headerOf(request.headers, "x-shopify-api-version");
  if (!topic || !given || !shop || !version) {
    return { verdict: "forbidden", status: 401 } as const;
  }
  if (!signatureValid(secret, request.rawBody, given)) {
    return { verdict: "forbidden", status: 401 } as const;
  }
  // The shop domain header is not signed alone, but it must match the shop of the credential.
  if (expectedShop !== undefined && shop.toLowerCase() !== `${expectedShop}.myshopify.com`) {
    return { verdict: "forbidden", status: 401 } as const;
  }
  // A webhook of another topic is not for this trigger. Shopify needs status 200.
  if (topic !== config.topic) {
    return { verdict: "ignore", response: { status: 200, body: { ok: true } } } as const;
  }
  return { verdict: "accept", input: request.body ?? {} } as const;
}

type HookState = { webhookId: string } | null | undefined;
type Access = ReturnType<typeof shopifyAccess>;
type Options = { signal: AbortSignal; timeoutMs: number };

/** Finds the webhook of this topic that has this address. */
async function findHook(
  access: Access,
  topic: string,
  url: string,
  options: Options,
): Promise<string | null> {
  const answer = await callShopify(
    access,
    { method: "GET", path: "/webhooks.json", query: { topic } },
    options,
  );
  const hooks = Array.isArray(answer.webhooks) ? answer.webhooks : [];
  for (const hook of hooks as { id?: number | string; address?: string }[]) {
    if (hook.address === url && hook.id !== undefined) return String(hook.id);
  }
  return null;
}

async function deleteHook(access: Access, webhookId: string, options: Options) {
  try {
    await callShopify(
      access,
      { method: "DELETE", path: `/webhooks/${encodeURIComponent(webhookId)}.json` },
      options,
    );
  } catch (error) {
    if (!(error instanceof ShopifyError && error.status === 404)) throw error;
  }
}

export default defineNode({
  type: "trigger.shopify",
  label: "Shopify Trigger",
  description: "Start the workflow on an event of a Shopify shop",
  category: "trigger",
  app: "Shopify",
  icon: "ShoppingBag01Icon",
  iconUrl: SHOPIFY_ICON,
  config: triggerConfig,
  defaultConfig: { authentication: "accessToken", topic: "orders/create" },
  // The credential makes and removes the webhook at Shopify, and holds the secret for the signature.
  credentialTypes: [
    SHOPIFY_ACCESS_TOKEN_CREDENTIAL,
    SHOPIFY_API_KEY_CREDENTIAL,
    SHOPIFY_OAUTH2_CREDENTIAL,
  ],
  credentialRules: {
    [SHOPIFY_ACCESS_TOKEN_CREDENTIAL]: { showWhen: { authentication: ["accessToken"] } },
    [SHOPIFY_API_KEY_CREDENTIAL]: { showWhen: { authentication: ["apiKey"] } },
    [SHOPIFY_OAUTH2_CREDENTIAL]: { showWhen: { authentication: ["oAuth2"] } },
  },
  ports: { in: [], out: ["out"] },
  subtitle: (config) => (typeof config.topic === "string" ? config.topic : undefined),
  // The input is the JSON body of the webhook. It depends on the topic.
  run: ({ input }) => ({ port: "out", data: input }),
  webhook: {
    async receive({ config: raw, credential, request }) {
      const config = triggerConfig.parse(raw);
      // Without a credential and its secret, no signature can be right.
      let secret = "";
      let shop = "";
      try {
        const access = shopifyAccess(credential);
        secret = access.secret;
        shop = access.shop;
      } catch {
        return { verdict: "forbidden", status: 401 };
      }
      return checkShopifyEvent(config, secret, request, shop);
    },

    /** Makes the webhook at Shopify. A webhook with this topic and address is used again. */
    async activate({ config: raw, credential, url, signal }: WebhookContext) {
      const config = triggerConfig.parse(raw);
      const access = shopifyAccess(credential);
      const options = { signal, timeoutMs: TIMEOUT_MS };
      const existing = await findHook(access, config.topic, url, options);
      if (existing) return { webhookId: existing } satisfies HookState;
      const answer = await callShopify(
        access,
        {
          method: "POST",
          path: "/webhooks.json",
          body: { webhook: { topic: config.topic, address: url, format: "json" } },
        },
        options,
      );
      const hook = answer.webhook as { id?: number | string } | undefined;
      if (hook?.id === undefined) throw new Error("Shopify did not give the ID of the webhook");
      return { webhookId: String(hook.id) } satisfies HookState;
    },

    /** Removes the webhook. A webhook that is gone already is fine. */
    async deactivate({ config: raw, credential, url, state, signal }: WebhookContext) {
      const access = shopifyAccess(credential);
      const options = { signal, timeoutMs: TIMEOUT_MS };
      const saved = state as HookState;
      if (saved?.webhookId) {
        await deleteHook(access, saved.webhookId, options);
      } else {
        const found = await findHook(access, triggerConfig.parse(raw).topic, url, options);
        if (found) await deleteHook(access, found, options);
      }
      return null;
    },
  },
  webhookTest: {
    hint: "A test run makes a webhook at Shopify for the test address. Make the event in the shop, such as a new order, to send it",
  },
});
