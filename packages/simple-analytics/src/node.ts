// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callSimpleAnalytics, SIMPLE_ANALYTICS_CREDENTIAL, simpleAnalyticsAccess } from "./api";
import { simpleAnalyticsConfig } from "./config";
import { SIMPLE_ANALYTICS_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "simpleAnalytics.api",
  label: "Simple Analytics",
  description: "Read stats and events, export raw data points, and manage websites",
  category: "integration",
  app: "Simple Analytics",
  actions: [
    { label: "Get stats", config: { resource: "stats", operation: "get" } },
    { label: "Get event totals", config: { resource: "stats", operation: "getEvents" } },
    { label: "Export data points", config: { resource: "export", operation: "getDataPoints" } },
    { label: "Get many websites", config: { resource: "website", operation: "getAll" } },
    { label: "Add a website", config: { resource: "website", operation: "add" } },
  ],
  icon: "ChartHistogramIcon",
  iconUrl: SIMPLE_ANALYTICS_ICON,
  config: simpleAnalyticsConfig,
  defaultConfig: {
    resource: "stats",
    operation: "get",
    events: "*",
    info: true,
    statsLimit: 50,
    filters: {},
    exportType: "pageviews",
    format: "json",
    robots: false,
    isPublic: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [SIMPLE_ANALYTICS_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "stats")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = simpleAnalyticsAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);
    const data = await callSimpleAnalytics(access, request.call, options);

    if (request.shape === "websites") {
      const websites = data.websites;
      return { port: "out", data: Array.isArray(websites) ? websites : [] };
    }
    if (request.shape === "text") return { port: "out", data: { text: data.text } };
    if (request.shape === "ndjson") {
      const lines = String(data.text ?? "")
        .split("\n")
        .filter((line) => line.trim() !== "");
      return { port: "out", data: lines.map((line) => JSON.parse(line) as unknown) };
    }
    if (request.call.text) {
      return { port: "out", data: JSON.parse(String(data.text ?? "{}")) as unknown };
    }
    return { port: "out", data };
  },
});
