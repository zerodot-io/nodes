// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callMailcheap, callMailcheapList, MAILCHEAP_CREDENTIAL, mailcheapAccess } from "./api";
import { mailcheapConfig } from "./config";
import { MAILCHEAP_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "mailcheap.api",
  label: "MailCheap",
  description:
    "Write and send newsletters, and manage contacts, segments, and automations with MailCheap",
  category: "integration",
  app: "MailCheap",
  actions: [
    { label: "Create a campaign", config: { resource: "campaign", operation: "create" } },
    { label: "Update a campaign", config: { resource: "campaign", operation: "update" } },
    { label: "Get many campaigns", config: { resource: "campaign", operation: "getAll" } },
    { label: "Send a campaign", config: { resource: "campaign", operation: "send" } },
    { label: "Schedule a campaign", config: { resource: "campaign", operation: "schedule" } },
    { label: "Send a test email", config: { resource: "campaign", operation: "sendTest" } },
    { label: "Get a campaign report", config: { resource: "campaign", operation: "getReport" } },
    { label: "Add a contact", config: { resource: "contact", operation: "create" } },
    { label: "Get a contact", config: { resource: "contact", operation: "get" } },
    { label: "Get many contacts", config: { resource: "contact", operation: "getAll" } },
    { label: "Update a contact", config: { resource: "contact", operation: "update" } },
    { label: "Add tags to contacts", config: { resource: "contact", operation: "addTags" } },
    { label: "Get many segments", config: { resource: "segment", operation: "getAll" } },
    { label: "Upload an image", config: { resource: "image", operation: "upload" } },
    { label: "Turn on an automation", config: { resource: "automation", operation: "turnOn" } },
  ],
  icon: "Mail01Icon",
  iconUrl: MAILCHEAP_ICON,
  config: mailcheapConfig,
  defaultConfig: {
    resource: "campaign",
    operation: "getAll",
    format: "markdown",
    additionalFields: {},
    sendOptions: {},
    testOptions: {},
    recipientFilter: "all",
    status: "active",
    consent: false,
    contactFields: {},
    match: "all",
    authorFields: {},
    imageSource: "binary",
    binaryProperty: "data",
    filters: {},
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [MAILCHEAP_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "campaign")}: ${config.operation}`
      : undefined,
  async run({ config, input, credential, signal }) {
    const access = mailcheapAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config, input);

    if (request.list) {
      const items = await callMailcheapList(
        access,
        request.call,
        request.list,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const data = await callMailcheap(access, request.call, options);
    return { port: "out", data: Object.keys(data).length > 0 ? data : { success: true } };
  },
});
