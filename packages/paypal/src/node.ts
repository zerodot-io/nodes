// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callPaypal, PAYPAL_CREDENTIAL, paypalAccess } from "./api";
import { paypalConfig } from "./config";
import { PAYPAL_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "paypal.api",
  label: "PayPal",
  description: "Create orders, invoices, and payouts in PayPal",
  category: "integration",
  app: "PayPal",
  actions: [
    { label: "Create an order", config: { resource: "order", operation: "create" } },
    { label: "Get an order", config: { resource: "order", operation: "get" } },
    { label: "Capture an order", config: { resource: "order", operation: "capture" } },
    { label: "Create a draft invoice", config: { resource: "invoice", operation: "createDraft" } },
    { label: "Send an invoice", config: { resource: "invoice", operation: "send" } },
    { label: "Get an invoice", config: { resource: "invoice", operation: "get" } },
    { label: "List invoices", config: { resource: "invoice", operation: "list" } },
    { label: "Create a payout batch", config: { resource: "payout", operation: "createBatch" } },
    { label: "Get a payout batch", config: { resource: "payout", operation: "getBatch" } },
    { label: "Get a payout item", config: { resource: "payout", operation: "getItem" } },
  ],
  icon: "CreditCardIcon",
  iconUrl: PAYPAL_ICON,
  config: paypalConfig,
  defaultConfig: {
    resource: "order",
    operation: "create",
    intent: "CAPTURE",
    timeoutMs: 30_000,
  },
  credentialTypes: [PAYPAL_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "order")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = paypalAccess(credential);
    const request = buildRequest(config);
    const data = await callPaypal(access, request.call, {
      signal,
      timeoutMs: config.timeoutMs,
    });
    return { port: "out", data };
  },
});
