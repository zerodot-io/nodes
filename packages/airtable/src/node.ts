// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { AIRTABLE_CREDENTIAL, airtableAccess, callAirtable, callAirtableList } from "./api";
import { airtableConfig } from "./config";
import { AIRTABLE_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "airtable.api",
  label: "Airtable",
  description: "List, get, create, update, and delete records in Airtable bases",
  category: "integration",
  app: "Airtable",
  actions: [
    { label: "List records", config: { resource: "record", operation: "list" } },
    { label: "Get a record", config: { resource: "record", operation: "get" } },
    { label: "Create a record", config: { resource: "record", operation: "create" } },
    { label: "Update a record", config: { resource: "record", operation: "update" } },
    { label: "Delete a record", config: { resource: "record", operation: "delete" } },
  ],
  icon: "Database01Icon",
  iconUrl: AIRTABLE_ICON,
  config: airtableConfig,
  defaultConfig: {
    resource: "record",
    operation: "list",
    returnAll: false,
    limit: 100,
    typecast: false,
    returnFieldsByFieldId: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [AIRTABLE_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "record")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = airtableAccess(credential);
    const request = buildRequest(config);
    const options = { signal, timeoutMs: config.timeoutMs };

    if (config.resource === "record" && config.operation === "list") {
      if (config.returnAll) {
        const query = { ...(request.query ?? {}) };
        delete query.maxRecords;
        delete query.pageSize;
        delete query.offset;
        // Max Records and Limit both cap the total. The smaller one wins.
        const total =
          config.maxRecords === undefined
            ? config.limit
            : Math.min(config.limit, config.maxRecords);
        const records = await callAirtableList(
          access,
          { ...request, query },
          total,
          options,
          config.pageSize,
        );
        return { port: "out", data: { records } };
      }
      const data = await callAirtable(access, request, options);
      return { port: "out", data: data ?? { records: [] } };
    }

    const data = await callAirtable(access, request, options);
    return { port: "out", data: data ?? { success: true } };
  },
});
