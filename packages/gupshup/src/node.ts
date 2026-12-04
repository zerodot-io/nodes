// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callGupshup, GUPSHUP_CREDENTIAL, gupshupAccess } from "./api";
import { gupshupConfig } from "./config";
import { GUPSHUP_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "gupshup.whatsapp",
  label: "Gupshup",
  description: "Send WhatsApp messages and manage templates in Gupshup",
  category: "integration",
  app: "Gupshup",
  actions: [
    {
      label: "Send a session message",
      config: { resource: "message", operation: "sendSession" },
    },
    {
      label: "Send a template message",
      config: { resource: "message", operation: "sendTemplate" },
    },
    { label: "List templates", config: { resource: "template", operation: "list" } },
  ],
  icon: "BubbleChatIcon",
  iconUrl: GUPSHUP_ICON,
  config: gupshupConfig,
  defaultConfig: {
    resource: "message",
    operation: "sendSession",
    sessionMessageType: "text",
    timeoutMs: 30_000,
  },
  credentialTypes: [GUPSHUP_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "message")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = gupshupAccess(credential);
    const request = buildRequest(config, access);
    const data = await callGupshup(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data };
  },
});
