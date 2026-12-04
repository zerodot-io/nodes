// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import {
  ACTIVECAMPAIGN_CREDENTIAL,
  activecampaignAccess,
  callActiveCampaign,
  callActiveCampaignList,
} from "./api";
import { activecampaignConfig } from "./config";
import { ACTIVECAMPAIGN_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "activecampaign.api",
  label: "ActiveCampaign",
  description: "Manage contacts, deals, accounts, tags, and lists in ActiveCampaign.",
  category: "integration",
  app: "ActiveCampaign",
  actions: [
    { label: "Create a contact", config: { resource: "contact", operation: "create" } },
    { label: "Sync a contact", config: { resource: "contact", operation: "sync" } },
    { label: "Get a contact", config: { resource: "contact", operation: "get" } },
    { label: "Get many contacts", config: { resource: "contact", operation: "getMany" } },
    { label: "Update a contact", config: { resource: "contact", operation: "update" } },
    { label: "Delete a contact", config: { resource: "contact", operation: "delete" } },
    { label: "Create a deal", config: { resource: "deal", operation: "create" } },
    { label: "Get a deal", config: { resource: "deal", operation: "get" } },
    { label: "Get many deals", config: { resource: "deal", operation: "getMany" } },
    { label: "Update a deal", config: { resource: "deal", operation: "update" } },
    { label: "Delete a deal", config: { resource: "deal", operation: "delete" } },
    { label: "Create an account", config: { resource: "account", operation: "create" } },
    { label: "Get an account", config: { resource: "account", operation: "get" } },
    { label: "Get many accounts", config: { resource: "account", operation: "getMany" } },
    { label: "Update an account", config: { resource: "account", operation: "update" } },
    { label: "Delete an account", config: { resource: "account", operation: "delete" } },
    { label: "Create a tag", config: { resource: "tag", operation: "create" } },
    { label: "Get many tags", config: { resource: "tag", operation: "getMany" } },
    { label: "Add a tag to a contact", config: { resource: "tag", operation: "addToContact" } },
    {
      label: "Remove a tag from a contact",
      config: { resource: "tag", operation: "removeFromContact" },
    },
    { label: "Get many lists", config: { resource: "list", operation: "getMany" } },
    { label: "Get a list", config: { resource: "list", operation: "get" } },
    { label: "Add a contact to a list", config: { resource: "list", operation: "addContact" } },
    {
      label: "Update a contact status on a list",
      config: { resource: "list", operation: "updateContactStatus" },
    },
  ],
  icon: "UserGroupIcon",
  iconUrl: ACTIVECAMPAIGN_ICON,
  config: activecampaignConfig,
  defaultConfig: {
    resource: "contact",
    operation: "sync",
    contactFields: {},
    dealFields: {},
    accountFields: {},
    tagType: "contact",
    listStatus: "1",
    returnAll: false,
    limit: 100,
    timeoutMs: 30_000,
  },
  credentialTypes: [ACTIVECAMPAIGN_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "contact")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = activecampaignAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.list) {
      const items = await callActiveCampaignList(
        access,
        request.call,
        request.list,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const answer = await callActiveCampaign(access, request.call, options);
    if (request.deletedId !== undefined) {
      return {
        port: "out",
        data: answer ?? { id: request.deletedId, deleted: true },
      };
    }
    return { port: "out", data: answer ?? { success: true } };
  },
});
