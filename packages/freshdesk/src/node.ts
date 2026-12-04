// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callFreshdesk, callFreshdeskList, FRESHDESK_CREDENTIAL, freshdeskAccess } from "./api";
import { freshdeskConfig } from "./config";
import { FRESHDESK_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "freshdesk.api",
  label: "Freshdesk",
  description: "Manage tickets, contacts, and companies in Freshdesk",
  category: "integration",
  app: "Freshdesk",
  actions: [
    { label: "Create a ticket", config: { resource: "ticket", operation: "create" } },
    { label: "Get a ticket", config: { resource: "ticket", operation: "get" } },
    { label: "List tickets", config: { resource: "ticket", operation: "list" } },
    { label: "Update a ticket", config: { resource: "ticket", operation: "update" } },
    { label: "Create a contact", config: { resource: "contact", operation: "create" } },
    { label: "Get a contact", config: { resource: "contact", operation: "get" } },
    { label: "List contacts", config: { resource: "contact", operation: "list" } },
    { label: "Update a contact", config: { resource: "contact", operation: "update" } },
    { label: "Create a company", config: { resource: "company", operation: "create" } },
    { label: "Get a company", config: { resource: "company", operation: "get" } },
    { label: "List companies", config: { resource: "company", operation: "list" } },
    { label: "Update a company", config: { resource: "company", operation: "update" } },
  ],
  icon: "HeadphonesIcon",
  iconUrl: FRESHDESK_ICON,
  config: freshdeskConfig,
  defaultConfig: {
    resource: "ticket",
    operation: "list",
    ticketCustomFields: {},
    contactCustomFields: {},
    companyCustomFields: {},
    includeDescription: false,
    page: 1,
    perPage: 30,
    returnAll: false,
    limit: 100,
    timeoutMs: 30_000,
  },
  credentialTypes: [FRESHDESK_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${config.operation}: ${String(config.resource ?? "ticket")}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = freshdeskAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.list) {
      const items = await callFreshdeskList(
        access,
        request.call as Parameters<typeof callFreshdeskList>[1],
        request.list.limit,
        options,
        request.list.maxPages,
      );
      return { port: "out", data: items };
    }

    const answer = await callFreshdesk(access, request.call, options);
    return { port: "out", data: answer ?? { success: true } };
  },
});
