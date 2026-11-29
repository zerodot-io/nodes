// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callMailchimp, callMailchimpList, MAILCHIMP_CREDENTIAL, mailchimpAccess } from "./api";
import { mailchimpConfig } from "./config";
import { MAILCHIMP_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "mailchimp.api",
  label: "Mailchimp",
  description: "Manage audience members, tags, groups, and campaigns with Mailchimp",
  category: "integration",
  app: "Mailchimp",
  // The names of the actions of the Mailchimp node.
  actions: [
    { label: "Create a member", config: { resource: "member", operation: "create" } },
    { label: "Update a member", config: { resource: "member", operation: "update" } },
    { label: "Get a member", config: { resource: "member", operation: "get" } },
    { label: "Get many members", config: { resource: "member", operation: "getAll" } },
    { label: "Delete a member", config: { resource: "member", operation: "delete" } },
    { label: "Add tags to a member", config: { resource: "memberTag", operation: "create" } },
    { label: "Remove tags from a member", config: { resource: "memberTag", operation: "delete" } },
    { label: "Get many list groups", config: { resource: "listGroup", operation: "getAll" } },
    { label: "Get a campaign", config: { resource: "campaign", operation: "get" } },
    { label: "Get many campaigns", config: { resource: "campaign", operation: "getAll" } },
    { label: "Send a campaign", config: { resource: "campaign", operation: "send" } },
    { label: "Replicate a campaign", config: { resource: "campaign", operation: "replicate" } },
    { label: "Resend a campaign", config: { resource: "campaign", operation: "resend" } },
    { label: "Delete a campaign", config: { resource: "campaign", operation: "delete" } },
  ],
  icon: "Mail01Icon",
  iconUrl: MAILCHIMP_ICON,
  config: mailchimpConfig,
  defaultConfig: {
    resource: "member",
    operation: "getAll",
    list: "",
    email: "",
    status: "subscribed",
    deletePermanent: false,
    isSyncing: false,
    memberFilters: {},
    campaignFilters: {},
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [MAILCHIMP_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "member")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = mailchimpAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.itemsKey) {
      const items = await callMailchimpList(
        access,
        request.call,
        request.itemsKey,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const data = await callMailchimp(access, request.call, options);
    // A delete, a send, and a tag change have no answer body. An empty answer says that the call worked.
    return { port: "out", data: Object.keys(data).length > 0 ? data : { success: true } };
  },
});
