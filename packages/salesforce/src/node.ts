// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import {
  callSalesforce,
  querySalesforce,
  SALESFORCE_OAUTH2_CREDENTIAL,
  salesforceAccess,
} from "./api";
import { salesforceConfig } from "./config";
import { SALESFORCE_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "salesforce.api",
  label: "Salesforce",
  description: "Create and manage records in Salesforce",
  category: "integration",
  app: "Salesforce",
  actions: [
    { label: "Create an account", config: { resource: "account", operation: "create" } },
    { label: "Get an account", config: { resource: "account", operation: "get" } },
    { label: "Update an account", config: { resource: "account", operation: "update" } },
    { label: "Delete an account", config: { resource: "account", operation: "delete" } },
    { label: "Get many accounts", config: { resource: "account", operation: "getMany" } },
    { label: "Create a contact", config: { resource: "contact", operation: "create" } },
    { label: "Get a contact", config: { resource: "contact", operation: "get" } },
    { label: "Update a contact", config: { resource: "contact", operation: "update" } },
    { label: "Delete a contact", config: { resource: "contact", operation: "delete" } },
    { label: "Get many contacts", config: { resource: "contact", operation: "getMany" } },
    { label: "Create a lead", config: { resource: "lead", operation: "create" } },
    { label: "Get a lead", config: { resource: "lead", operation: "get" } },
    { label: "Update a lead", config: { resource: "lead", operation: "update" } },
    { label: "Delete a lead", config: { resource: "lead", operation: "delete" } },
    { label: "Get many leads", config: { resource: "lead", operation: "getMany" } },
    { label: "Create an opportunity", config: { resource: "opportunity", operation: "create" } },
    { label: "Get an opportunity", config: { resource: "opportunity", operation: "get" } },
    { label: "Update an opportunity", config: { resource: "opportunity", operation: "update" } },
    { label: "Delete an opportunity", config: { resource: "opportunity", operation: "delete" } },
    { label: "Get many opportunities", config: { resource: "opportunity", operation: "getMany" } },
    { label: "Create an SObject record", config: { resource: "sobject", operation: "create" } },
    { label: "Get an SObject record", config: { resource: "sobject", operation: "get" } },
    { label: "Update an SObject record", config: { resource: "sobject", operation: "update" } },
    { label: "Delete an SObject record", config: { resource: "sobject", operation: "delete" } },
    { label: "Execute a SOQL query", config: { resource: "query", operation: "execute" } },
  ],
  icon: "CloudIcon",
  iconUrl: SALESFORCE_ICON,
  config: salesforceConfig,
  defaultConfig: {
    resource: "account",
    operation: "getMany",
    returnAll: false,
    limit: 200,
    apiVersion: "60.0",
    timeoutMs: 30_000,
  },
  credentialTypes: [SALESFORCE_OAUTH2_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "account")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = salesforceAccess(credential, config.apiVersion);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (
      config.operation === "getMany" ||
      (config.resource === "query" && config.operation === "execute")
    ) {
      const soql =
        typeof request.query?.q === "string" ? request.query.q : String(request.query?.q ?? "");
      const items = await querySalesforce(access, soql, {
        ...options,
        limit: config.returnAll ? null : config.limit,
      });
      return { port: "out", data: items };
    }

    const data = await callSalesforce(access, request, options);

    if (data === null) {
      if (config.operation === "delete" || config.operation === "update") {
        return {
          port: "out",
          data: {
            success: true,
            ...(config.recordId ? { id: config.recordId } : {}),
          },
        };
      }
      return { port: "out", data: { success: true } };
    }

    return { port: "out", data };
  },
});
