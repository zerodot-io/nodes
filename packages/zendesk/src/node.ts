// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import {
  callZendesk,
  collectCursor,
  collectSearch,
  ZENDESK_CREDENTIAL,
  zendeskAccess,
} from "./api";
import { zendeskConfig } from "./config";
import { ZENDESK_ICON } from "./icon";
import { buildRequest, responseKey, searchAnswerKey, unwrapRecord } from "./request";

export default defineNode({
  type: "zendesk.api",
  label: "Zendesk",
  description: "Create and manage tickets, users, and organizations in Zendesk",
  category: "integration",
  app: "Zendesk",
  actions: [
    { label: "Create a ticket", config: { resource: "ticket", operation: "create" } },
    { label: "Get a ticket", config: { resource: "ticket", operation: "get" } },
    { label: "Update a ticket", config: { resource: "ticket", operation: "update" } },
    { label: "List tickets", config: { resource: "ticket", operation: "list" } },
    { label: "Search tickets", config: { resource: "ticket", operation: "search" } },
    { label: "Create a user", config: { resource: "user", operation: "create" } },
    { label: "Get a user", config: { resource: "user", operation: "get" } },
    { label: "Update a user", config: { resource: "user", operation: "update" } },
    { label: "List users", config: { resource: "user", operation: "list" } },
    { label: "Search users", config: { resource: "user", operation: "search" } },
    { label: "Create an organization", config: { resource: "organization", operation: "create" } },
    { label: "Get an organization", config: { resource: "organization", operation: "get" } },
    { label: "Update an organization", config: { resource: "organization", operation: "update" } },
    { label: "List organizations", config: { resource: "organization", operation: "list" } },
    { label: "Search organizations", config: { resource: "organization", operation: "search" } },
  ],
  icon: "Ticket01Icon",
  iconUrl: ZENDESK_ICON,
  config: zendeskConfig,
  defaultConfig: {
    resource: "ticket",
    operation: "create",
    returnAll: false,
    limit: 100,
    timeoutMs: 30_000,
  },
  credentialTypes: [ZENDESK_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "ticket")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = zendeskAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);
    const key = responseKey(config);

    if (config.operation === "list") {
      const items = await collectCursor(
        access,
        request.path,
        key,
        request.query,
        options,
        config.returnAll ? null : config.limit,
      );
      return { port: "out", data: { [key]: items } };
    }

    if (config.operation === "search") {
      const items = await collectSearch(
        access,
        request,
        searchAnswerKey(config.resource),
        options,
        config.returnAll ? null : config.limit,
      );
      return { port: "out", data: { [key]: items } };
    }

    const answer = await callZendesk(access, request, options);
    return { port: "out", data: unwrapRecord(answer, key) as Record<string, unknown> };
  },
});
