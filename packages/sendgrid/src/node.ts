// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callSendGrid, SENDGRID_CREDENTIAL, sendgridAccess } from "./api";
import { sendgridConfig } from "./config";
import { SENDGRID_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "sendgrid.api",
  label: "SendGrid",
  description: "Send emails and manage SendGrid contacts, lists, templates, and global stats",
  category: "integration",
  app: "SendGrid",
  actions: [
    { label: "Send an email", config: { resource: "mail", operation: "send" } },
    { label: "Upsert contacts", config: { resource: "contact", operation: "upsert" } },
    { label: "Search contacts", config: { resource: "contact", operation: "search" } },
    { label: "Get contacts by emails", config: { resource: "contact", operation: "getByEmails" } },
    { label: "Delete contacts", config: { resource: "contact", operation: "delete" } },
    { label: "List marketing lists", config: { resource: "list", operation: "getAll" } },
    { label: "Create a marketing list", config: { resource: "list", operation: "create" } },
    { label: "Delete a marketing list", config: { resource: "list", operation: "delete" } },
    { label: "List templates", config: { resource: "template", operation: "getAll" } },
    { label: "Get a template", config: { resource: "template", operation: "get" } },
    { label: "Create a template", config: { resource: "template", operation: "create" } },
    { label: "Get global stats", config: { resource: "stat", operation: "getGlobal" } },
  ],
  icon: "Mail01Icon",
  iconUrl: SENDGRID_ICON,
  config: sendgridConfig,
  defaultConfig: {
    resource: "mail",
    operation: "send",
    sandboxMode: false,
    deleteAllContacts: false,
    deleteContacts: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [SENDGRID_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "mail")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = sendgridAccess(credential);
    const request = buildRequest(config);
    const data = await callSendGrid(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
