// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callIntercom, INTERCOM_CREDENTIAL, intercomAccess } from "./api";
import { intercomConfig } from "./config";
import { INTERCOM_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "intercom.api",
  label: "Intercom",
  description: "Manage contacts, conversations, and notes in Intercom",
  category: "integration",
  app: "Intercom",
  actions: [
    { label: "Create a contact", config: { resource: "contact", operation: "create" } },
    { label: "Get a contact", config: { resource: "contact", operation: "get" } },
    { label: "Update a contact", config: { resource: "contact", operation: "update" } },
    { label: "List contacts", config: { resource: "contact", operation: "list" } },
    { label: "Search contacts", config: { resource: "contact", operation: "search" } },
    { label: "Create a conversation", config: { resource: "conversation", operation: "create" } },
    { label: "Get a conversation", config: { resource: "conversation", operation: "get" } },
    { label: "List conversations", config: { resource: "conversation", operation: "list" } },
    { label: "Search conversations", config: { resource: "conversation", operation: "search" } },
    { label: "Reply to a conversation", config: { resource: "conversation", operation: "reply" } },
    { label: "Create a note", config: { resource: "note", operation: "create" } },
    { label: "List notes", config: { resource: "note", operation: "list" } },
  ],
  icon: "BubbleChatIcon",
  iconUrl: INTERCOM_ICON,
  config: intercomConfig,
  defaultConfig: {
    resource: "contact",
    operation: "list",
    timeoutMs: 30_000,
  },
  credentialTypes: [INTERCOM_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "contact")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = intercomAccess(credential);
    const request = buildRequest(config);
    const data = await callIntercom(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
