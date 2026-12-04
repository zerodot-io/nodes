// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callRazorpay, RAZORPAY_CREDENTIAL, razorpayAccess } from "./api";
import { razorpayConfig } from "./config";
import { RAZORPAY_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "razorpay.api",
  label: "Razorpay",
  description: "Manage payments, orders, refunds, customers, and invoices in Razorpay",
  category: "integration",
  app: "Razorpay",
  actions: [
    { label: "Capture a payment", config: { resource: "payment", operation: "capture" } },
    { label: "Get a payment", config: { resource: "payment", operation: "get" } },
    { label: "List payments", config: { resource: "payment", operation: "getMany" } },
    { label: "Create an order", config: { resource: "order", operation: "create" } },
    { label: "Get an order", config: { resource: "order", operation: "get" } },
    { label: "Create a refund", config: { resource: "refund", operation: "create" } },
    { label: "Create a customer", config: { resource: "customer", operation: "create" } },
    { label: "Create an invoice", config: { resource: "invoice", operation: "create" } },
    { label: "Issue an invoice", config: { resource: "invoice", operation: "issue" } },
  ],
  icon: "CreditCard01Icon",
  iconUrl: RAZORPAY_ICON,
  config: razorpayConfig,
  defaultConfig: {
    resource: "payment",
    operation: "getMany",
    timeoutMs: 30_000,
  },
  credentialTypes: [RAZORPAY_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "payment")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = razorpayAccess(credential);
    const request = buildRequest(config);
    const data = await callRazorpay(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
