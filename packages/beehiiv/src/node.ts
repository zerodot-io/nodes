// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { BEEHIIV_CREDENTIAL, beehiivAccess, callBeehiiv, callBeehiivList } from "./api";
import { beehiivConfig } from "./config";
import { BEEHIIV_ICON } from "./icon";
import { buildRequest } from "./request";

/** beehiiv puts the item in `data`. Warnings about custom fields stay with the item. */
export function unwrap(answer: Record<string, unknown>): unknown {
  if (Object.keys(answer).length === 0) return { success: true };
  const { data, warnings } = answer;
  if (data === undefined) return answer;
  if (Array.isArray(warnings) && warnings.length > 0 && typeof data === "object" && data) {
    return { ...data, warnings };
  }
  return data;
}

export default defineNode({
  type: "beehiiv.api",
  label: "beehiiv",
  description: "Manage subscribers, posts, segments, custom fields, and automations in beehiiv",
  category: "integration",
  app: "beehiiv",
  actions: [
    { label: "Create a subscription", config: { resource: "subscription", operation: "create" } },
    { label: "Get a subscription", config: { resource: "subscription", operation: "get" } },
    { label: "Get many subscriptions", config: { resource: "subscription", operation: "getAll" } },
    { label: "Update a subscription", config: { resource: "subscription", operation: "update" } },
    { label: "Delete a subscription", config: { resource: "subscription", operation: "delete" } },
    {
      label: "Add tags to a subscription",
      config: { resource: "subscription", operation: "addTag" },
    },
    {
      label: "Remove tags from a subscription",
      config: { resource: "subscription", operation: "removeTag" },
    },
    { label: "Create a post", config: { resource: "post", operation: "create" } },
    { label: "Get a post", config: { resource: "post", operation: "get" } },
    { label: "Get many posts", config: { resource: "post", operation: "getAll" } },
    { label: "Delete a post", config: { resource: "post", operation: "delete" } },
    { label: "Get a publication", config: { resource: "publication", operation: "get" } },
    { label: "Get many publications", config: { resource: "publication", operation: "getAll" } },
    { label: "Get a segment", config: { resource: "segment", operation: "get" } },
    { label: "Get many segments", config: { resource: "segment", operation: "getAll" } },
    {
      label: "Get the subscribers of a segment",
      config: { resource: "segment", operation: "getMembers" },
    },
    { label: "Delete a segment", config: { resource: "segment", operation: "delete" } },
    { label: "Create a custom field", config: { resource: "customField", operation: "create" } },
    { label: "Get many custom fields", config: { resource: "customField", operation: "getAll" } },
    { label: "Update a custom field", config: { resource: "customField", operation: "update" } },
    { label: "Delete a custom field", config: { resource: "customField", operation: "delete" } },
    { label: "Get many automations", config: { resource: "automation", operation: "getAll" } },
    {
      label: "Add a subscriber to an automation",
      config: { resource: "automation", operation: "addSubscriber" },
    },
    { label: "Get many tiers", config: { resource: "tier", operation: "getAll" } },
    {
      label: "Get the referral program",
      config: { resource: "referralProgram", operation: "get" },
    },
  ],
  icon: "Mail01Icon",
  iconUrl: BEEHIIV_ICON,
  config: beehiivConfig,
  defaultConfig: {
    resource: "subscription",
    operation: "create",
    publicationId: "",
    email: "",
    additionalFields: {},
    updateFields: {},
    filters: {},
    postFields: {},
    postFilters: {},
    segmentFilters: {},
    expandSubscription: [],
    expandPost: [],
    expandPublication: [],
    expandTier: [],
    includeStats: false,
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [BEEHIIV_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "subscription")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = beehiivAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.list) {
      const items = await callBeehiivList(
        access,
        request.call,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const answer = await callBeehiiv(access, request.call, options);
    // A delete has no answer body. An empty answer says that the call worked.
    return { port: "out", data: unwrap(answer) };
  },
});
