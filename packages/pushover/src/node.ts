// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callPushover, PUSHOVER_CREDENTIAL, pushoverAccess } from "./api";
import { pushoverConfig } from "./config";
import { PUSHOVER_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "pushover.api",
  label: "Pushover",
  description: "Send push notifications and check emergency receipts with Pushover",
  category: "integration",
  app: "Pushover",
  actions: [
    { label: "Send a message", config: { resource: "message", operation: "send" } },
    { label: "Validate a user", config: { resource: "user", operation: "validate" } },
    { label: "Get a receipt", config: { resource: "receipt", operation: "get" } },
    { label: "Cancel a receipt", config: { resource: "receipt", operation: "cancel" } },
  ],
  icon: "Notification03Icon",
  iconUrl: PUSHOVER_ICON,
  config: pushoverConfig,
  defaultConfig: {
    resource: "message",
    operation: "send",
    priority: 0,
    html: false,
    monospace: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [PUSHOVER_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "message")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = pushoverAccess(credential);
    const request = buildRequest(config, access);
    const data = await callPushover(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
