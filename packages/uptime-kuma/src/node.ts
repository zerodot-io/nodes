// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callUK, UK_CREDENTIAL, ukAccess } from "./api";
import { ukConfig } from "./config";
import { UK_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "uptime-kuma.api",
  label: "Uptime Kuma",
  description: "Read public status pages and send Push monitor heartbeats in Uptime Kuma",
  category: "integration",
  app: "Uptime Kuma",
  actions: [
    { label: "Get a status page", config: { resource: "statusPage", operation: "get" } },
    {
      label: "Get status page heartbeat",
      config: { resource: "statusPage", operation: "getHeartbeat" },
    },
    { label: "Send a push heartbeat", config: { resource: "push", operation: "send" } },
  ],
  icon: "Activity01Icon",
  iconUrl: UK_ICON,
  config: ukConfig,
  defaultConfig: {
    resource: "statusPage",
    operation: "get",
    status: "up",
    timeoutMs: 30_000,
  },
  credentialTypes: [UK_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "statusPage")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = ukAccess(credential);
    const request = buildRequest(config);
    const data = await callUK(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
