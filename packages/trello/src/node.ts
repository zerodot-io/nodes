// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { TRELLO_CREDENTIAL, callTrello, trelloAccess } from "./api";
import { trelloConfig } from "./config";
import { TRELLO_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "trello.api",
  label: "Trello",
  description: "Create and manage cards, lists, and boards in Trello",
  category: "integration",
  app: "Trello",
  actions: [
    { label: "Create a card", config: { resource: "card", operation: "create" } },
    { label: "Get a card", config: { resource: "card", operation: "get" } },
    { label: "Update a card", config: { resource: "card", operation: "update" } },
    { label: "Delete a card", config: { resource: "card", operation: "delete" } },
    { label: "Get lists on a board", config: { resource: "list", operation: "getAll" } },
    { label: "Get boards for a member", config: { resource: "board", operation: "getAll" } },
  ],
  icon: "Task01Icon",
  iconUrl: TRELLO_ICON,
  config: trelloConfig,
  defaultConfig: {
    resource: "card",
    operation: "create",
    member: "me",
    filter: "open",
    timeoutMs: 30_000,
  },
  credentialTypes: [TRELLO_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "card")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = trelloAccess(credential);
    const request = buildRequest(config);
    const data = await callTrello(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
