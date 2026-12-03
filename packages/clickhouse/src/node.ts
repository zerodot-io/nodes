// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { CLICKHOUSE_CREDENTIAL, callClickHouse, clickhouseAccess } from "./api";
import { clickhouseConfig } from "./config";
import { CLICKHOUSE_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "clickhouse.api",
  label: "ClickHouse",
  description: "Execute queries and explore databases and tables in ClickHouse",
  category: "integration",
  app: "ClickHouse",
  actions: [
    { label: "Execute a query", config: { resource: "query", operation: "execute" } },
    { label: "List databases", config: { resource: "database", operation: "list" } },
    { label: "List tables", config: { resource: "table", operation: "list" } },
  ],
  icon: "Database01Icon",
  iconUrl: CLICKHOUSE_ICON,
  config: clickhouseConfig,
  defaultConfig: {
    resource: "query",
    operation: "execute",
    timeoutMs: 30_000,
  },
  credentialTypes: [CLICKHOUSE_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "query")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = clickhouseAccess(credential);
    const request = buildRequest(config);
    const data = await callClickHouse(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
