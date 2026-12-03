// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callTailscale, TAILSCALE_CREDENTIAL, tailscaleAccess } from "./api";
import { tailscaleConfig } from "./config";
import { TAILSCALE_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "tailscale.api",
  label: "Tailscale",
  description: "List and manage devices and DNS settings in a Tailscale tailnet",
  category: "integration",
  app: "Tailscale",
  actions: [
    { label: "List devices", config: { resource: "device", operation: "list" } },
    { label: "Get a device", config: { resource: "device", operation: "get" } },
    { label: "Authorize a device", config: { resource: "device", operation: "authorize" } },
    { label: "Delete a device", config: { resource: "device", operation: "delete" } },
    { label: "Get DNS nameservers", config: { resource: "dns", operation: "getNameservers" } },
  ],
  icon: "Globe02Icon",
  iconUrl: TAILSCALE_ICON,
  config: tailscaleConfig,
  defaultConfig: {
    resource: "device",
    operation: "list",
    timeoutMs: 30_000,
  },
  credentialTypes: [TAILSCALE_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "device")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = tailscaleAccess(credential);
    const request = buildRequest(config, access.tailnet);
    const data = await callTailscale(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
