// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callCloudflare, CLOUDFLARE_CREDENTIAL, cloudflareAccess } from "./api";
import { cloudflareConfig } from "./config";
import { CLOUDFLARE_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "cloudflare.api",
  label: "Cloudflare",
  description: "Manage Cloudflare zones and DNS records",
  category: "integration",
  app: "Cloudflare",
  actions: [
    { label: "List zones", config: { resource: "zone", operation: "list" } },
    { label: "Get a zone", config: { resource: "zone", operation: "get" } },
    { label: "List DNS records", config: { resource: "dnsRecord", operation: "list" } },
    { label: "Create a DNS record", config: { resource: "dnsRecord", operation: "create" } },
    { label: "Update a DNS record", config: { resource: "dnsRecord", operation: "update" } },
    { label: "Delete a DNS record", config: { resource: "dnsRecord", operation: "delete" } },
  ],
  icon: "CloudIcon",
  iconUrl: CLOUDFLARE_ICON,
  config: cloudflareConfig,
  defaultConfig: {
    resource: "zone",
    operation: "list",
    timeoutMs: 30_000,
  },
  credentialTypes: [CLOUDFLARE_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "zone")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = cloudflareAccess(credential);
    const request = buildRequest(config);
    const data = await callCloudflare(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
