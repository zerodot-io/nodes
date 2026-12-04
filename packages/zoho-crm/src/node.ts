// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import {
  callZoho,
  callZohoList,
  isSuccessRecord,
  recordError,
  recordResults,
  ZOHO_CRM_CREDENTIAL,
  zohoAccess,
} from "./api";
import { zohoCrmConfig } from "./config";
import { ZOHO_CRM_ICON } from "./icon";
import { buildRequest } from "./request";

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const unwrapRecord = (answer: unknown): unknown => {
  const data = asRecord(answer).data;
  if (Array.isArray(data) && data.length === 1) return data[0];
  return answer;
};

const checkRecordResults = (answer: unknown, label: string): unknown => {
  const results = recordResults(answer);
  if (results.length === 0) return answer ?? { success: true };
  const failed = results.filter((result) => !isSuccessRecord(result));
  if (failed.length > 0) {
    const messages = failed.map(recordError).join("; ");
    throw new Error(`Zoho CRM ${label} failed: ${messages}`);
  }
  return results.length === 1 ? results[0] : answer;
};

export default defineNode({
  type: "zoho-crm.api",
  label: "Zoho CRM",
  description: "Manage leads, contacts, accounts, and deals in Zoho CRM",
  category: "integration",
  app: "Zoho CRM",
  actions: [
    { label: "Get a lead", config: { resource: "lead", operation: "get" } },
    { label: "Get many leads", config: { resource: "lead", operation: "getAll" } },
    { label: "Create a lead", config: { resource: "lead", operation: "create" } },
    { label: "Update a lead", config: { resource: "lead", operation: "update" } },
    { label: "Delete leads", config: { resource: "lead", operation: "delete" } },
    { label: "Search leads", config: { resource: "lead", operation: "search" } },
    { label: "Get a contact", config: { resource: "contact", operation: "get" } },
    { label: "Get many contacts", config: { resource: "contact", operation: "getAll" } },
    { label: "Create a contact", config: { resource: "contact", operation: "create" } },
    { label: "Update a contact", config: { resource: "contact", operation: "update" } },
    { label: "Delete contacts", config: { resource: "contact", operation: "delete" } },
    { label: "Search contacts", config: { resource: "contact", operation: "search" } },
    { label: "Get an account", config: { resource: "account", operation: "get" } },
    { label: "Get many accounts", config: { resource: "account", operation: "getAll" } },
    { label: "Create an account", config: { resource: "account", operation: "create" } },
    { label: "Update an account", config: { resource: "account", operation: "update" } },
    { label: "Delete accounts", config: { resource: "account", operation: "delete" } },
    { label: "Search accounts", config: { resource: "account", operation: "search" } },
    { label: "Get a deal", config: { resource: "deal", operation: "get" } },
    { label: "Get many deals", config: { resource: "deal", operation: "getAll" } },
    { label: "Create a deal", config: { resource: "deal", operation: "create" } },
    { label: "Update a deal", config: { resource: "deal", operation: "update" } },
    { label: "Delete deals", config: { resource: "deal", operation: "delete" } },
    { label: "Search deals", config: { resource: "deal", operation: "search" } },
  ],
  icon: "UserGroupIcon",
  iconUrl: ZOHO_CRM_ICON,
  config: zohoCrmConfig,
  defaultConfig: {
    resource: "lead",
    operation: "getAll",
    searchBy: "criteria",
    record: {},
    returnAll: false,
    limit: 100,
    timeoutMs: 30_000,
  },
  credentialTypes: [ZOHO_CRM_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${config.operation}: ${String(config.resource ?? "lead")}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = zohoAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.list) {
      const items = await callZohoList(
        access,
        request.call,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const answer = await callZoho(access, request.call, options);

    if (config.operation === "get") {
      return { port: "out", data: unwrapRecord(answer) };
    }

    if (
      config.operation === "create" ||
      config.operation === "update" ||
      config.operation === "delete"
    ) {
      return { port: "out", data: checkRecordResults(answer, config.operation) };
    }

    return { port: "out", data: answer ?? { success: true } };
  },
});
