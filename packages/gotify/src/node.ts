// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callGotify, GOTIFY_CREDENTIAL, gotifyAccess } from "./api";
import { gotifyConfig } from "./config";
import { GOTIFY_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "gotify.api",
  label: "Gotify",
  description: "Send, read, and delete messages, and list applications in Gotify",
  category: "integration",
  app: "Gotify",
  actions: [
    { label: "Create a message", config: { resource: "message", operation: "create" } },
    { label: "Get all messages", config: { resource: "message", operation: "getAll" } },
    { label: "Delete a message", config: { resource: "message", operation: "delete" } },
    { label: "Get all applications", config: { resource: "application", operation: "getAll" } },
  ],
  icon: "Notification03Icon",
  iconUrl: GOTIFY_ICON,
  config: gotifyConfig,
  defaultConfig: {
    resource: "message",
    operation: "create",
    priority: 5,
    timeoutMs: 30_000,
  },
  credentialTypes: [GOTIFY_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "message")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = gotifyAccess(credential);
    const request = buildRequest(config);
    const data = await callGotify(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
