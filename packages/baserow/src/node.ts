// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { BASEROW_CREDENTIAL, baserowAccess, callBaserow } from "./api";
import { baserowConfig } from "./config";
import { BASEROW_ICON } from "./icon";
import { buildRequest } from "./request";

type RowListResponse = {
  count?: number;
  next?: string | null;
  previous?: string | null;
  results?: unknown[];
};

function asRowList(value: unknown): RowListResponse {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Baserow row list returned an unexpected response");
  }
  return value as RowListResponse;
}

export default defineNode({
  type: "baserow.api",
  label: "Baserow",
  description: "Create, read, update, and delete rows in Baserow, and list tables and fields",
  category: "integration",
  app: "Baserow",
  actions: [
    { label: "List rows", config: { resource: "row", operation: "list" } },
    { label: "Get a row", config: { resource: "row", operation: "get" } },
    { label: "Create a row", config: { resource: "row", operation: "create" } },
    { label: "Update a row", config: { resource: "row", operation: "update" } },
    { label: "Delete a row", config: { resource: "row", operation: "delete" } },
    { label: "List tables", config: { resource: "table", operation: "list" } },
    { label: "List fields", config: { resource: "field", operation: "list" } },
  ],
  icon: "Database01Icon",
  iconUrl: BASEROW_ICON,
  config: baserowConfig,
  defaultConfig: {
    resource: "row",
    operation: "list",
    userFieldNames: false,
    returnAll: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [BASEROW_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "row")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = baserowAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };

    if (config.resource === "row" && config.operation === "list" && config.returnAll) {
      const pageSize = config.size ?? 200;
      let page = config.page ?? 1;
      const limit = config.limit;
      const results: unknown[] = [];
      let count: number | undefined;

      while (true) {
        const request = buildRequest({ ...config, returnAll: false, page, size: pageSize });
        const answer = asRowList(await callBaserow(access, request, options));
        if (typeof answer.count === "number") count = answer.count;
        const pageResults = Array.isArray(answer.results) ? answer.results : [];
        for (const row of pageResults) {
          results.push(row);
          if (limit !== undefined && results.length >= limit) {
            return {
              port: "out",
              data: { count: count ?? results.length, next: null, previous: null, results },
            };
          }
        }
        if (answer.next == null || pageResults.length === 0) {
          return {
            port: "out",
            data: { count: count ?? results.length, next: null, previous: null, results },
          };
        }
        page += 1;
      }
    }

    const request = buildRequest(config);
    const data = await callBaserow(access, request, options);
    return { port: "out", data: data ?? { success: true } };
  },
});
