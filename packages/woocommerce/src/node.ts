// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callWoo, callWooList, WOOCOMMERCE_CREDENTIAL, wooAccess } from "./api";
import { woocommerceConfig } from "./config";
import { WOOCOMMERCE_ICON } from "./icon";
import { loaders } from "./loaders";
import { buildRequest } from "./request";

export default defineNode({
  type: "woocommerce.api",
  label: "WooCommerce",
  description: "Manage customers, orders, and products with WooCommerce",
  category: "integration",
  app: "WooCommerce",
  // The names of the actions of the WooCommerce node.
  actions: [
    { label: "Create a customer", config: { resource: "customer", operation: "create" } },
    { label: "Delete a customer", config: { resource: "customer", operation: "delete" } },
    { label: "Get a customer", config: { resource: "customer", operation: "get" } },
    { label: "Get many customers", config: { resource: "customer", operation: "getAll" } },
    { label: "Update a customer", config: { resource: "customer", operation: "update" } },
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
  icon: "ShoppingCart01Icon",
  iconUrl: WOOCOMMERCE_ICON,
  config: woocommerceConfig,
  loadOptions: loaders,
  defaultConfig: {
    resource: "product",
    operation: "create",
    name: "",
    email: "",
    customerId: "",
    productId: "",
    orderId: "",
    customerAdditionalFields: {},
    customerUpdateFields: {},
    customerFilters: {},
    productAdditionalFields: {},
    productUpdateFields: {},
    productOptions: {},
    orderAdditionalFields: {},
    orderUpdateFields: {},
    orderOptions: {},
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [WOOCOMMERCE_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${config.operation}: ${String(config.resource ?? "product")}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = wooAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.list) {
      const items = await callWooList(
        access,
        request.call,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }
    const data = await callWoo(access, request.call, options);
    return { port: "out", data };
  },
});
