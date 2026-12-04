// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callKlaviyo, callKlaviyoList, KLAVIYO_CREDENTIAL, klaviyoAccess } from "./api";
import { klaviyoConfig } from "./config";
import { KLAVIYO_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "klaviyo.api",
  label: "Klaviyo",
  description: "Manage profiles, lists, events, and campaigns in Klaviyo",
  category: "integration",
  app: "Klaviyo",
  actions: [
    { label: "Get many profiles", config: { resource: "profile", operation: "getMany" } },
    { label: "Get a profile", config: { resource: "profile", operation: "get" } },
    { label: "Create a profile", config: { resource: "profile", operation: "create" } },
    { label: "Update a profile", config: { resource: "profile", operation: "update" } },
    { label: "Get many lists", config: { resource: "list", operation: "getMany" } },
    { label: "Get a list", config: { resource: "list", operation: "get" } },
    { label: "Create a list", config: { resource: "list", operation: "create" } },
    { label: "Add profiles to a list", config: { resource: "list", operation: "addProfiles" } },
    {
      label: "Remove profiles from a list",
      config: { resource: "list", operation: "removeProfiles" },
    },
    { label: "Create an event", config: { resource: "event", operation: "create" } },
    { label: "Get many events", config: { resource: "event", operation: "getMany" } },
    { label: "Get an event", config: { resource: "event", operation: "get" } },
    { label: "Get many campaigns", config: { resource: "campaign", operation: "getMany" } },
    { label: "Get a campaign", config: { resource: "campaign", operation: "get" } },
  ],
  icon: "Mail01Icon",
  iconUrl: KLAVIYO_ICON,
  config: klaviyoConfig,
  defaultConfig: {
    resource: "profile",
    operation: "getMany",
    campaignChannel: "email",
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [KLAVIYO_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "profile")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = klaviyoAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.list) {
      const items = await callKlaviyoList(
        access,
        request.call,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const data = await callKlaviyo(access, request.call, options);
    // Relationship changes return 204 and event create may return 202 with no body.
    return { port: "out", data: Object.keys(data).length > 0 ? data : { success: true } };
  },
});
