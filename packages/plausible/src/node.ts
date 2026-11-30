// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callPlausible, callPlausibleList, PLAUSIBLE_CREDENTIAL, plausibleAccess } from "./api";
import { plausibleConfig } from "./config";
import { PLAUSIBLE_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "plausible.api",
  label: "Plausible",
  description:
    "Query stats, record events, and manage sites, goals, and guests with Plausible Analytics",
  category: "integration",
  app: "Plausible",
  actions: [
    { label: "Query stats", config: { resource: "stats", operation: "query" } },
    { label: "Get realtime visitors", config: { resource: "stats", operation: "realtime" } },
    { label: "Get aggregate stats", config: { resource: "stats", operation: "aggregate" } },
    { label: "Get timeseries stats", config: { resource: "stats", operation: "timeseries" } },
    { label: "Get a stats breakdown", config: { resource: "stats", operation: "breakdown" } },
    { label: "Send an event", config: { resource: "event", operation: "send" } },
    { label: "Get many sites", config: { resource: "site", operation: "getAll" } },
    { label: "Get a site", config: { resource: "site", operation: "get" } },
    { label: "Create a site", config: { resource: "site", operation: "create" } },
    { label: "Get many goals", config: { resource: "goal", operation: "getAll" } },
    { label: "Find or create a goal", config: { resource: "goal", operation: "findOrCreate" } },
    {
      label: "Find or create a shared link",
      config: { resource: "sharedLink", operation: "findOrCreate" },
    },
    { label: "Invite a guest", config: { resource: "guest", operation: "invite" } },
  ],
  icon: "ChartLineData01Icon",
  iconUrl: PLAUSIBLE_ICON,
  config: plausibleConfig,
  defaultConfig: {
    resource: "stats",
    operation: "query",
    dateRange: "30d",
    metrics: ["visitors"],
    includeImports: false,
    includeTimeLabels: false,
    includeTotalRows: false,
    period: "30d",
    withImported: false,
    compare: "none",
    interval: "default",
    interactive: true,
    debugRequest: false,
    trackerScriptConfiguration: {},
    goalType: "event",
    role: "viewer",
    returnAll: false,
    limit: 100,
    timeoutMs: 30_000,
  },
  credentialTypes: [PLAUSIBLE_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "stats")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = plausibleAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.list) {
      const items = await callPlausibleList(
        access,
        request.call,
        request.list,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const data = await callPlausible(access, request.call, options);
    return { port: "out", data: Object.keys(data).length > 0 ? data : { success: true } };
  },
});
