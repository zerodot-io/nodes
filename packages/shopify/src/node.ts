// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, LOAD_OPTIONS_MAX } from "@zerodot/node-sdk";
import {
  callShopify,
  callShopifyList,
  SHOPIFY_ACCESS_TOKEN_CREDENTIAL,
  SHOPIFY_API_KEY_CREDENTIAL,
  SHOPIFY_OAUTH2_CREDENTIAL,
  shopifyAccess,
} from "./api";
import { shopifyConfig } from "./config";
import { SHOPIFY_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "shopify.api",
  label: "Shopify",
  description: "Manage orders and products with the Shopify Admin API",
  category: "integration",
  app: "Shopify",
  // The names of the actions of the Shopify node.
  actions: [
    { label: "Create an order", config: { resource: "order", operation: "create" } },
    { label: "Delete an order", config: { resource: "order", operation: "delete" } },
    { label: "Get an order", config: { resource: "order", operation: "get" } },
    { label: "Get many orders", config: { resource: "order", operation: "getAll" } },
    { label: "Update an order", config: { resource: "order", operation: "update" } },
    { label: "Create a product", config: { resource: "product", operation: "create" } },
    { label: "Delete a product", config: { resource: "product", operation: "delete" } },
    { label: "Get a product", config: { resource: "product", operation: "get" } },
    { label: "Get many products", config: { resource: "product", operation: "getAll" } },
    { label: "Update a product", config: { resource: "product", operation: "update" } },
  ],
  icon: "ShoppingBag01Icon",
  iconUrl: SHOPIFY_ICON,
  config: shopifyConfig,
  defaultConfig: {
    authentication: "accessToken",
    resource: "order",
    operation: "create",
    lineItems: [],
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [
    SHOPIFY_ACCESS_TOKEN_CREDENTIAL,
    SHOPIFY_API_KEY_CREDENTIAL,
    SHOPIFY_OAUTH2_CREDENTIAL,
  ],
  // The Authentication field says which credential type the user picks.
  credentialRules: {
    [SHOPIFY_ACCESS_TOKEN_CREDENTIAL]: { showWhen: { authentication: ["accessToken"] } },
    [SHOPIFY_API_KEY_CREDENTIAL]: { showWhen: { authentication: ["apiKey"] } },
    [SHOPIFY_OAUTH2_CREDENTIAL]: { showWhen: { authentication: ["oAuth2"] } },
  },
  loadOptions: {
    // The locations of the shop. The label is the name. The value is the ID.
    locations: async ({ credential, signal }) => {
      const items = await callShopifyList(
        shopifyAccess(credential),
        { method: "GET", path: "/locations.json", query: { fields: "id,name" } },
        "locations",
        LOAD_OPTIONS_MAX,
        { signal, timeoutMs: 15_000 },
      );
      return (items as { id?: number | string; name?: string }[])
        .filter((item) => item.id !== undefined)
        .map((item) => ({ label: item.name ?? String(item.id), value: String(item.id) }));
    },
  },
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${config.operation}: ${String(config.resource ?? "order")}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = shopifyAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.itemsKey) {
      const items = await callShopifyList(
        access,
        request.call,
        request.itemsKey,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const data = await callShopify(access, request.call, options);
    // A delete has no answer body. An object says that the call worked.
    if (request.empty) return { port: "out", data: { success: true } };
    return { port: "out", data: request.resultKey ? (data[request.resultKey] ?? data) : data };
  },
});
