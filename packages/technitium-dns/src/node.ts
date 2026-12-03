// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callTechnitiumDns, TECHNITIUM_DNS_CREDENTIAL, technitiumDnsAccess } from "./api";
import { technitiumDnsConfig } from "./config";
import { TECHNITIUM_DNS_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "technitium_dns.api",
  label: "Technitium DNS",
  description: "Manage zones and DNS records in Technitium DNS Server",
  category: "integration",
  app: "Technitium DNS",
  actions: [
    { label: "List zones", config: { resource: "zone", operation: "getAll" } },
    { label: "Create a zone", config: { resource: "zone", operation: "create" } },
    { label: "Get zone options", config: { resource: "zone", operation: "getOptions" } },
    { label: "Delete a zone", config: { resource: "zone", operation: "delete" } },
    { label: "Add a record", config: { resource: "record", operation: "add" } },
    { label: "Get records", config: { resource: "record", operation: "getMany" } },
  ],
  icon: "Dns01Icon",
  iconUrl: TECHNITIUM_DNS_ICON,
  config: technitiumDnsConfig,
  defaultConfig: {
    resource: "zone",
    operation: "getAll",
    zoneType: "Primary",
    recordType: "A",
    overwrite: false,
    listZone: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [TECHNITIUM_DNS_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "zone")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = technitiumDnsAccess(credential);
    const request = buildRequest(config);
    const data = await callTechnitiumDns(access, request, {
      signal,
      timeoutMs: config.timeoutMs,
    });
    return { port: "out", data: data ?? { success: true } };
  },
});
