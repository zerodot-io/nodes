// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callPosthog, callPosthogList, POSTHOG_CREDENTIAL, posthogAccess } from "./api";
import { posthogConfig } from "./config";
import { POSTHOG_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "posthog.api",
  label: "PostHog",
  description:
    "Capture events, evaluate feature flags, run HogQL queries, and manage persons, cohorts, insights, and experiments with PostHog",
  category: "integration",
  app: "PostHog",
  actions: [
    { label: "Capture an event", config: { resource: "event", operation: "capture" } },
    { label: "Identify a user", config: { resource: "event", operation: "identify" } },
    { label: "Get many events", config: { resource: "event", operation: "getAll" } },
    { label: "Get many persons", config: { resource: "person", operation: "getAll" } },
    { label: "Evaluate feature flags", config: { resource: "featureFlag", operation: "evaluate" } },
    { label: "Create a feature flag", config: { resource: "featureFlag", operation: "create" } },
    { label: "Update a feature flag", config: { resource: "featureFlag", operation: "update" } },
    { label: "Get many feature flags", config: { resource: "featureFlag", operation: "getAll" } },
    { label: "Create a cohort", config: { resource: "cohort", operation: "create" } },
    { label: "Get many insights", config: { resource: "insight", operation: "getAll" } },
    { label: "Run a HogQL query", config: { resource: "query", operation: "run" } },
    { label: "Create an annotation", config: { resource: "annotation", operation: "create" } },
    { label: "Get many surveys", config: { resource: "survey", operation: "getAll" } },
  ],
  icon: "ChartLineData01Icon",
  iconUrl: POSTHOG_ICON,
  config: posthogConfig,
  defaultConfig: {
    resource: "event",
    operation: "capture",
    queryFilters: {},
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [POSTHOG_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "event")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = posthogAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config, access);

    if (request.list) {
      const items = await callPosthogList(
        access,
        request.call,
        request.list,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const data = await callPosthog(access, request.call, options);
    const empty = typeof data === "object" && data !== null && Object.keys(data).length === 0;
    return { port: "out", data: empty ? { success: true } : data };
  },
});
