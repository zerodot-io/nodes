// SPDX-License-Identifier: AGPL-3.0-only
import type { MicrosoftExcelConfig } from "./config";

export type ExcelRequest = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** Full path after the Graph base, for example `/me/drive/items/.../workbook/worksheets`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
  action: string;
};

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Microsoft Excel ${operation} needs "${name}"`);
  return trimmed;
};

/** Encode a path/name segment. Graph IDs/names with {} must be URL-encoded. */
export const seg = (value: string): string => encodeURIComponent(value);

/** Encode a drive path while preserving slashes. */
export const encodeDrivePath = (path: string): string => {
  const normalized = path.trim().replace(/^\/+/, "");
  return normalized
    .split("/")
    .filter((part) => part.length > 0)
    .map(seg)
    .join("/");
};

/** The workbook prefix for Graph workbook endpoints. */
export function workbookPrefix(
  config: Pick<MicrosoftExcelConfig, "itemId" | "itemPath" | "workbookId">,
): string {
  const itemId = config.itemId?.trim() || config.workbookId?.trim();
  if (itemId) return `/me/drive/items/${seg(itemId)}/workbook`;
  const itemPath = config.itemPath?.trim();
  if (itemPath) return `/me/drive/root:/${encodeDrivePath(itemPath)}:/workbook`;
  throw new Error("Provide either Workbook Item ID or Item Path");
}

const rangePath = (worksheet: string, address: string): string => {
  const addr = address.replace(/'/g, "''");
  return `/worksheets/${seg(worksheet)}/range(address='${addr}')`;
};

/** The Microsoft Graph request for one operation, without the network. */
export function buildRequest(config: MicrosoftExcelConfig): ExcelRequest {
  const prefix = workbookPrefix(config);
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "worksheet.list":
      return {
        method: "GET",
        path: `${prefix}/worksheets`,
        action: "list worksheets",
      };
    case "worksheet.getUsedRange": {
      const worksheet = need(config.worksheet, "worksheet", op);
      return {
        method: "GET",
        path: `${prefix}/worksheets/${seg(worksheet)}/usedRange(valuesOnly=${config.valuesOnly ? "true" : "false"})`,
        action: "get the used range",
      };
    }
    case "worksheet.add": {
      const body: Record<string, unknown> = {};
      const name = config.name?.trim();
      if (name) body.name = name;
      return {
        method: "POST",
        path: `${prefix}/worksheets/add`,
        body,
        action: "add a worksheet",
      };
    }
    case "table.list": {
      const worksheet = config.worksheetForTable?.trim();
      return {
        method: "GET",
        path: worksheet ? `${prefix}/worksheets/${seg(worksheet)}/tables` : `${prefix}/tables`,
        action: "list tables",
      };
    }
    case "table.listRows": {
      const table = need(config.table, "table", op);
      const query: Record<string, string | number | boolean | undefined> = {};
      if (config.top !== undefined) query.$top = config.top;
      return {
        method: "GET",
        path: `${prefix}/tables/${seg(table)}/rows`,
        query,
        action: "list table rows",
      };
    }
    case "table.addRows": {
      const table = need(config.table, "table", op);
      if (config.values === undefined) throw new Error(`Microsoft Excel ${op} needs "values"`);
      return {
        method: "POST",
        path: `${prefix}/tables/${seg(table)}/rows`,
        body: { values: config.values },
        action: "add table rows",
      };
    }
    case "range.get": {
      const worksheet = need(config.worksheet, "worksheet", op);
      const range = need(config.range, "range", op);
      return {
        method: "GET",
        path: `${prefix}${rangePath(worksheet, range)}`,
        action: "get the range",
      };
    }
    case "range.update": {
      const worksheet = need(config.worksheet, "worksheet", op);
      const range = need(config.range, "range", op);
      if (config.values === undefined) throw new Error(`Microsoft Excel ${op} needs "values"`);
      return {
        method: "PATCH",
        path: `${prefix}${rangePath(worksheet, range)}`,
        body: { values: config.values },
        action: "update the range",
      };
    }
  }

  throw new Error(`Unknown Microsoft Excel operation "${op}"`);
}
