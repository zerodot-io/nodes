// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { CRISP_CREDENTIAL, callCrisp, crispAccess } from "./api";
import { crispConfig } from "./config";
import { CRISP_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "crisp.api",
  label: "Crisp",
  description: "Manage conversations, messages, and people in Crisp",
  category: "integration",
  app: "Crisp",
  actions: [
    { label: "List conversations", config: { resource: "conversation", operation: "list" } },
    { label: "Create a conversation", config: { resource: "conversation", operation: "create" } },
    { label: "Get a conversation", config: { resource: "conversation", operation: "get" } },
    {
      label: "Change conversation state",
      config: { resource: "conversation", operation: "changeState" },
    },
    { label: "Send a message", config: { resource: "message", operation: "send" } },
    { label: "Get messages", config: { resource: "message", operation: "getMessages" } },
    { label: "Get a people profile", config: { resource: "people", operation: "getProfile" } },
    {
      label: "Create a people profile",
      config: { resource: "people", operation: "createProfile" },
    },
    {
      label: "Update a people profile",
      config: { resource: "people", operation: "updateProfile" },
    },
    { label: "List people profiles", config: { resource: "people", operation: "listProfiles" } },
  ],
  icon: "Message01Icon",
  iconUrl: CRISP_ICON,
  config: crispConfig,
  defaultConfig: {
    resource: "conversation",
    operation: "list",
    pageNumber: 1,
    messageType: "text",
    from: "operator",
    origin: "chat",
    timeoutMs: 30_000,
  },
  credentialTypes: [CRISP_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "conversation")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = crispAccess(credential);
    const request = buildRequest(access, config);
    const data = await callCrisp(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
