// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callPiHole, PIHOLE_CREDENTIAL, piholeAccess } from "./api";
import { piholeConfig } from "./config";
import { PIHOLE_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "pihole.api",
  label: "Pi-hole",
  description: "Monitor and control Pi-hole. Get stats, check blocking status, and manage blocking",
  category: "integration",
  app: "Pi-hole",
  actions: [
    { label: "Get summary stats", config: { resource: "stats", operation: "getSummary" } },
    {
      label: "Get recently blocked domains",
      config: { resource: "stats", operation: "getRecentBlocked" },
    },
    { label: "Get blocking status", config: { resource: "blocking", operation: "getStatus" } },
    { label: "Enable blocking", config: { resource: "blocking", operation: "enable" } },
    { label: "Disable blocking", config: { resource: "blocking", operation: "disable" } },
    { label: "Get recent queries", config: { resource: "queries", operation: "getRecent" } },
  ],
  icon: "Shield01Icon",
  iconUrl: PIHOLE_ICON,
  config: piholeConfig,
  defaultConfig: {
    resource: "stats",
    operation: "getSummary",
    timeoutMs: 30_000,
  },
  credentialTypes: [PIHOLE_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "stats")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = piholeAccess(credential);
    const request = buildRequest(config);
    const data = await callPiHole(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
