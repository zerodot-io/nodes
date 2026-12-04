// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callGrafana, GRAFANA_CREDENTIAL, grafanaAccess } from "./api";
import { grafanaConfig } from "./config";
import { GRAFANA_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "grafana.api",
  label: "Grafana",
  description: "Manage dashboards, folders, datasources, and annotations in Grafana",
  category: "integration",
  app: "Grafana",
  actions: [
    { label: "Search dashboards", config: { resource: "dashboard", operation: "search" } },
    { label: "Get a dashboard", config: { resource: "dashboard", operation: "getByUid" } },
    {
      label: "Create or update a dashboard",
      config: { resource: "dashboard", operation: "createOrUpdate" },
    },
    { label: "Delete a dashboard", config: { resource: "dashboard", operation: "delete" } },
    { label: "List folders", config: { resource: "folder", operation: "list" } },
    { label: "Create a folder", config: { resource: "folder", operation: "create" } },
    { label: "List datasources", config: { resource: "datasource", operation: "list" } },
    { label: "List annotations", config: { resource: "annotation", operation: "list" } },
    { label: "Create an annotation", config: { resource: "annotation", operation: "create" } },
  ],
  icon: "ChartLineData01Icon",
  iconUrl: GRAFANA_ICON,
  config: grafanaConfig,
  defaultConfig: {
    resource: "dashboard",
    operation: "search",
    overwrite: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [GRAFANA_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "dashboard")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = grafanaAccess(credential);
    const request = buildRequest(config);
    const data = await callGrafana(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
