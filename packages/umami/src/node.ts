// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callUmami, callUmamiList, itemsOf, UMAMI_CREDENTIAL, umamiAccess } from "./api";
import { umamiConfig } from "./config";
import { UMAMI_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "umami.api",
  label: "Umami",
  description:
    "Read website analytics, manage websites, teams, and reports, and send events with Umami",
  category: "integration",
  app: "Umami",
  actions: [
    { label: "Get many websites", config: { resource: "website", operation: "getAll" } },
    { label: "Get website stats", config: { resource: "stats", operation: "getStats" } },
    { label: "Get pageviews over time", config: { resource: "stats", operation: "getPageviews" } },
    { label: "Get ranked metrics", config: { resource: "stats", operation: "getMetrics" } },
    { label: "Get many events", config: { resource: "event", operation: "getAll" } },
    { label: "Get many sessions", config: { resource: "session", operation: "getAll" } },
    { label: "Get active visitors", config: { resource: "stats", operation: "getActive" } },
    { label: "Get realtime activity", config: { resource: "realtime", operation: "get" } },
    { label: "Send an event", config: { resource: "send", operation: "event" } },
    { label: "Send a pageview", config: { resource: "send", operation: "pageview" } },
    { label: "Create a website", config: { resource: "website", operation: "create" } },
  ],
  icon: "ChartLineData01Icon",
  iconUrl: UMAMI_ICON,
  config: umamiConfig,
  defaultConfig: {
    resource: "website",
    operation: "getAll",
    dateRange: {},
    filters: {},
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [UMAMI_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "website")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = umamiAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.list) {
      const items = await callUmamiList(
        access,
        request.call,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const answer = await callUmami(access, request.call, options);
    const items = itemsOf(answer);
    if (items) return { port: "out", data: items };
    if (typeof answer === "string") return { port: "out", data: { data: answer } };
    if (typeof answer === "object" && answer !== null && Object.keys(answer).length > 0) {
      return { port: "out", data: answer };
    }
    return { port: "out", data: { success: true } };
  },
});
