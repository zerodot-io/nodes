// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callMautic, extractItems, extractTotal, MAUTIC_CREDENTIAL, mauticAccess } from "./api";
import { mauticConfig } from "./config";
import { MAUTIC_ICON } from "./icon";
import { buildListRequest, buildRequest, listKeys } from "./request";

export default defineNode({
  type: "mautic.api",
  label: "Mautic",
  description: "Manage contacts, companies, campaigns, emails, and segments in Mautic",
  category: "integration",
  app: "Mautic",
  actions: [
    { label: "Create a contact", config: { resource: "contact", operation: "create" } },
    { label: "Delete a contact", config: { resource: "contact", operation: "delete" } },
    { label: "Get a contact", config: { resource: "contact", operation: "get" } },
    { label: "Get many contacts", config: { resource: "contact", operation: "getMany" } },
    { label: "Update a contact", config: { resource: "contact", operation: "update" } },
    {
      label: "Add a contact to a company",
      config: { resource: "company", operation: "addContact" },
    },
    { label: "Create a company", config: { resource: "company", operation: "create" } },
    { label: "Delete a company", config: { resource: "company", operation: "delete" } },
    { label: "Get a company", config: { resource: "company", operation: "get" } },
    { label: "Get many companies", config: { resource: "company", operation: "getMany" } },
    {
      label: "Remove a contact from a company",
      config: { resource: "company", operation: "removeContact" },
    },
    { label: "Update a company", config: { resource: "company", operation: "update" } },
    {
      label: "Add a contact to a campaign",
      config: { resource: "campaign", operation: "addContact" },
    },
    { label: "Get a campaign", config: { resource: "campaign", operation: "get" } },
    { label: "Get many campaigns", config: { resource: "campaign", operation: "getMany" } },
    {
      label: "Remove a contact from a campaign",
      config: { resource: "campaign", operation: "removeContact" },
    },
    { label: "Get an email", config: { resource: "email", operation: "get" } },
    { label: "Get many emails", config: { resource: "email", operation: "getMany" } },
    {
      label: "Send an email to a contact",
      config: { resource: "email", operation: "sendToContact" },
    },
    {
      label: "Send an email to a segment",
      config: { resource: "email", operation: "sendToSegment" },
    },
    {
      label: "Add a contact to a segment",
      config: { resource: "segment", operation: "addContact" },
    },
    { label: "Get a segment", config: { resource: "segment", operation: "get" } },
    { label: "Get many segments", config: { resource: "segment", operation: "getMany" } },
    {
      label: "Remove a contact from a segment",
      config: { resource: "segment", operation: "removeContact" },
    },
  ],
  icon: "UserMultiple02Icon",
  iconUrl: MAUTIC_ICON,
  config: mauticConfig,
  defaultConfig: {
    resource: "contact",
    operation: "getMany",
    returnAll: false,
    limit: 30,
    timeoutMs: 30_000,
  },
  credentialTypes: [MAUTIC_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "contact")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = mauticAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };

    if (config.operation === "getMany") {
      const { plural } = listKeys(config.resource);
      const pageSize = config.returnAll ? 30 : Math.max(1, config.limit);
      const items: unknown[] = [];
      let start = 0;
      let previous: string | undefined;

      while (true) {
        const answer = await callMautic(access, buildListRequest(config, start, pageSize), options);
        const page = extractItems(answer, plural);
        const total = extractTotal(answer);
        // Without a total, a repeated page means that Mautic ignores `start`. Stop there.
        const seen = JSON.stringify(page);
        if (total === undefined && seen === previous) break;
        previous = seen;
        items.push(...page);

        if (!config.returnAll && items.length >= config.limit) {
          return { port: "out", data: items.slice(0, config.limit) };
        }

        start += page.length;
        // Without a total, read until Mautic returns an empty page.
        if (page.length === 0 || (total !== undefined && start >= total)) break;
        if (!config.returnAll) break;
      }

      return { port: "out", data: config.returnAll ? items : items.slice(0, config.limit) };
    }

    const request = buildRequest(config);
    const data = await callMautic(access, request, options);
    return { port: "out", data: data ?? { success: true } };
  },
});
