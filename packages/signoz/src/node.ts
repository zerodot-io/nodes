// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callSigNoz, SIGNOZ_CREDENTIAL, signozAccess } from "./api";
import { signozConfig } from "./config";
import { SIGNOZ_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "signoz.api",
  label: "SigNoz",
  description: "Query dashboards, alert rules, and telemetry in SigNoz",
  category: "integration",
  app: "SigNoz",
  actions: [
    { label: "List dashboards", config: { resource: "dashboard", operation: "list" } },
    { label: "Get a dashboard", config: { resource: "dashboard", operation: "get" } },
    { label: "List alert rules", config: { resource: "alertRule", operation: "list" } },
    { label: "Get an alert rule", config: { resource: "alertRule", operation: "get" } },
    { label: "Run a query", config: { resource: "query", operation: "run" } },
  ],
  icon: "Activity01Icon",
  iconUrl: SIGNOZ_ICON,
  config: signozConfig,
  defaultConfig: {
    resource: "dashboard",
    operation: "list",
    timeoutMs: 30_000,
  },
  credentialTypes: [SIGNOZ_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "dashboard")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = signozAccess(credential);
    const request = buildRequest(config);
    const data = await callSigNoz(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
