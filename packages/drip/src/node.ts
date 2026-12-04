// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callDrip, callDripList, DRIP_CREDENTIAL, dripAccess } from "./api";
import { dripConfig } from "./config";
import { DRIP_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "drip.api",
  label: "Drip",
  description: "Manage subscribers, tags, events, campaigns, and workflows in Drip",
  category: "integration",
  app: "Drip",
  actions: [
    {
      label: "Create or update a subscriber",
      config: { resource: "subscriber", operation: "createOrUpdate" },
    },
    { label: "Get a subscriber", config: { resource: "subscriber", operation: "get" } },
    { label: "Get many subscribers", config: { resource: "subscriber", operation: "getMany" } },
    {
      label: "Unsubscribe a subscriber from all",
      config: { resource: "subscriber", operation: "unsubscribeAll" },
    },
    { label: "Delete a subscriber", config: { resource: "subscriber", operation: "delete" } },
    { label: "List tags", config: { resource: "tag", operation: "list" } },
    { label: "Apply a tag", config: { resource: "tag", operation: "apply" } },
    { label: "Remove a tag", config: { resource: "tag", operation: "remove" } },
    { label: "Record an event", config: { resource: "event", operation: "record" } },
    { label: "List campaigns", config: { resource: "campaign", operation: "list" } },
    { label: "Get a campaign", config: { resource: "campaign", operation: "get" } },
    { label: "Activate a campaign", config: { resource: "campaign", operation: "activate" } },
    { label: "Pause a campaign", config: { resource: "campaign", operation: "pause" } },
    { label: "Subscribe to a campaign", config: { resource: "campaign", operation: "subscribe" } },
    { label: "List workflows", config: { resource: "workflow", operation: "list" } },
    { label: "Get a workflow", config: { resource: "workflow", operation: "get" } },
    { label: "Activate a workflow", config: { resource: "workflow", operation: "activate" } },
    { label: "Pause a workflow", config: { resource: "workflow", operation: "pause" } },
    {
      label: "Start a subscriber on a workflow",
      config: { resource: "workflow", operation: "startSubscriber" },
    },
    {
      label: "Remove a subscriber from a workflow",
      config: { resource: "workflow", operation: "removeSubscriber" },
    },
  ],
  icon: "Mail01Icon",
  iconUrl: DRIP_ICON,
  config: dripConfig,
  defaultConfig: {
    resource: "subscriber",
    operation: "getMany",
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [DRIP_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "subscriber")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = dripAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config, access.accountId);

    if (request.itemsKey) {
      const items = await callDripList(
        access,
        request.call,
        request.itemsKey,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const data = await callDrip(access, request.call, options);
    // A delete, a tag apply, and an event record may have no body. An empty answer says the call worked.
    return { port: "out", data: Object.keys(data).length > 0 ? data : { success: true } };
  },
});
