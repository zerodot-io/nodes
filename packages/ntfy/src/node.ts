// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callNtfy, NTFY_CREDENTIAL, ntfyAccess } from "./api";
import { ntfyConfig } from "./config";
import { NTFY_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "ntfy.api",
  label: "ntfy",
  description: "Publish notifications and read messages from ntfy topics",
  category: "integration",
  app: "ntfy",
  actions: [
    { label: "Publish a message", config: { resource: "message", operation: "publish" } },
    { label: "Get messages", config: { resource: "message", operation: "get" } },
  ],
  icon: "Notification03Icon",
  iconUrl: NTFY_ICON,
  config: ntfyConfig,
  defaultConfig: {
    resource: "message",
    operation: "publish",
    priority: 3,
    since: "all",
    limit: 100,
    timeoutMs: 30_000,
  },
  credentialTypes: [NTFY_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "message")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = ntfyAccess(credential);
    const request = buildRequest(config);
    const data = await callNtfy(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
