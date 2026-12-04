// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { type CallOptions, callGraph, EXCEL_OAUTH2_CREDENTIAL, excelToken } from "./api";
import { microsoftExcelConfig } from "./config";
import { EXCEL_ICON } from "./icon";
import { buildRequest } from "./request";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const nextLinkOf = (answer: unknown): string | undefined => {
  if (!isObject(answer)) return undefined;
  const value = answer["@odata.nextLink"];
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
};

const valueList = (answer: unknown): unknown[] => {
  if (!isObject(answer) || !Array.isArray(answer.value)) return [];
  return answer.value;
};

async function listRows(
  token: string,
  config: { returnAll: boolean },
  request: ReturnType<typeof buildRequest>,
  options: CallOptions,
): Promise<unknown> {
  const first = await callGraph(token, request, options);
  if (!config.returnAll) return first;
  const rows = [...valueList(first)];
  let next = nextLinkOf(first);
  while (next) {
    const page = await callGraph(
      token,
      { method: "GET", path: next, action: "list table rows" },
      options,
    );
    rows.push(...valueList(page));
    next = nextLinkOf(page);
  }
  if (isObject(first)) {
    const { "@odata.nextLink": _next, ...rest } = first;
    return { ...rest, value: rows };
  }
  return { value: rows };
}

export default defineNode({
  type: "microsoft_excel.api",
  label: "Microsoft Excel",
  description: "Read and write data in Microsoft Excel workbooks via Microsoft Graph",
  category: "integration",
  app: "Microsoft Excel",
  actions: [
    { label: "List worksheets", config: { resource: "worksheet", operation: "list" } },
    {
      label: "Get worksheet used range",
      config: { resource: "worksheet", operation: "getUsedRange" },
    },
    { label: "Add a worksheet", config: { resource: "worksheet", operation: "add" } },
    { label: "List tables", config: { resource: "table", operation: "list" } },
    { label: "List table rows", config: { resource: "table", operation: "listRows" } },
    { label: "Add table rows", config: { resource: "table", operation: "addRows" } },
    { label: "Get a range", config: { resource: "range", operation: "get" } },
    { label: "Update a range", config: { resource: "range", operation: "update" } },
  ],
  icon: "Table01Icon",
  iconUrl: EXCEL_ICON,
  config: microsoftExcelConfig,
  defaultConfig: {
    resource: "worksheet",
    operation: "list",
    valuesOnly: false,
    returnAll: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [EXCEL_OAUTH2_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "worksheet")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const options: CallOptions = { signal, timeoutMs: config.timeoutMs };
    const token = await excelToken(credential, options);
    const request = buildRequest(config);
    const data =
      config.resource === "table" && config.operation === "listRows"
        ? await listRows(token, config, request, options)
        : await callGraph(token, request, options);
    return { port: "out", data: data ?? { success: true } };
  },
});
