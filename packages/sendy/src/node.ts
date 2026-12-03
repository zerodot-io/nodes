// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callSendy, SENDY_CREDENTIAL, sendyAccess } from "./api";
import { sendyConfig } from "./config";
import { SENDY_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "sendy.api",
  label: "Sendy",
  description: "Subscribe and manage subscribers, check status, and create campaigns in Sendy",
  category: "integration",
  app: "Sendy",
  actions: [
    { label: "Subscribe", config: { resource: "subscriber", operation: "subscribe" } },
    { label: "Unsubscribe", config: { resource: "subscriber", operation: "unsubscribe" } },
    { label: "Get subscription status", config: { resource: "subscriber", operation: "status" } },
    {
      label: "Get active subscriber count",
      config: { resource: "subscriber", operation: "activeCount" },
    },
    { label: "Delete a subscriber", config: { resource: "subscriber", operation: "delete" } },
    { label: "Create a campaign", config: { resource: "campaign", operation: "create" } },
  ],
  icon: "Mail01Icon",
  iconUrl: SENDY_ICON,
  config: sendyConfig,
  defaultConfig: {
    resource: "subscriber",
    operation: "subscribe",
    sendCampaign: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [SENDY_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "subscriber")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = sendyAccess(credential);
    const request = buildRequest(config);
    const data = await callSendy(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
