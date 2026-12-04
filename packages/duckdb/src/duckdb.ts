// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, isRecord, resolveTemplate, toItems } from "@zerodot/node-sdk";
import { z } from "zod";
import { DUCKDB_ICON } from "./icon";

export const DUCKDB_CREDENTIAL_TYPES = ["duckdb"];

const OPERATIONS = ["executeQuery"] as const;

type Param = string | number | boolean | null;
type Row = Record<string, unknown>;

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

/** The `{{ }}` parts of a text. */
const getResolvables = (value: string): string[] => value.match(/\{\{[\s\S]*?\}\}/g) ?? [];

/** Values for `?` marks when no expression is used. Commas split it. */
function stringToArray(value: string): string[] {
  return value
    .split(",")
    .filter((entry) => entry)
    .map((entry) => entry.trim());
}

function toParam(value: unknown): Param {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  return JSON.stringify(value);
}

/**
 * The values for the query parameters of one item. Each expression gives one value, also when
 * the value has commas. An expression that gives a list gives one value for each element. A
 * missing value is NULL. Without an expression the text splits on commas.
 */
export function queryParameterValues(
  raw: string | undefined,
  evaluate: (expression: string) => unknown,
): Param[] {
  if (!raw) return [];
  const resolvables = getResolvables(raw);
  if (resolvables.length === 0) return stringToArray(raw);
  const values: Param[] = [];
  for (const resolvable of resolvables) {
    const evaluated = evaluate(resolvable);
    if (Array.isArray(evaluated)) {
      for (const element of evaluated) {
        if (element === undefined) values.push(null);
        else if (typeof element === "object" && element !== null)
          values.push(JSON.stringify(element));
        else values.push(toParam(element));
      }
    } else if (evaluated === null || evaluated === undefined) {
      values.push(null);
    } else {
      values.push(toParam(evaluated));
    }
  }
  return values;
}

/** `{ "a": "" }` becomes `{ "a": null }`. The top level only. */
export function replaceEmptyStrings(item: Row): Row {
  return Object.fromEntries(
    Object.entries(item).map(([key, value]) => [key, value === "" ? null : value]),
  );
}

/** A result value made safe for JSON. */
export function normalizeValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return Buffer.from(value).toString("base64");
  if (Array.isArray(value)) return value.map((entry) => normalizeValue(entry));
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, normalizeValue(entry)]),
    );
  }
  if (typeof value === "object") {
    // Fallback for other objects (e.g. DuckDB-specific wrappers).
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length > 0) {
      return Object.fromEntries(entries.map(([key, entry]) => [key, normalizeValue(entry)]));
    }
    return String(value);
  }
  return String(value);
}

function normalizeRows(rows: Row[]): Row[] {
  return rows.map(
    (row) =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [key, normalizeValue(value)]),
      ) as Row,
  );
}

function rowsChanged(result: unknown): number | undefined {
  if (!isRecord(result)) return undefined;
  const changed = result.rowsChanged;
  if (typeof changed === "bigint") {
    const asNumber = Number(changed);
    return Number.isSafeInteger(asNumber) ? asNumber : undefined;
  }
  if (typeof changed === "number" && Number.isFinite(changed)) return changed;
  return undefined;
}

const option = (title: string) => ({ option: true, title });

const config = z.object({
  operation: z
    .enum(OPERATIONS)
    .default("executeQuery")
    .meta({
      title: "Operation",
      labels: { executeQuery: "Execute SQL" },
      hints: { executeQuery: "Execute an SQL query" },
    }),
  query: z
    .string()
    .default("")
    .meta({
      title: "Query",
      ui: "code",
      placeholder: "e.g. SELECT id, name FROM product WHERE quantity > ? AND price <= ?",
      description:
        "The SQL query to execute. You can use expressions and ? marks to refer to the 'Query Parameters' set in options below.",
      showWhen: { operation: ["executeQuery"] },
      requiredWhenShown: true,
    }),
  queryReplacement: z
    .string()
    .optional()
    .meta({
      ...option("Query Parameters"),
      placeholder: "e.g. value1,value2,value3",
      description:
        "Comma-separated list of the values you want to use as query parameters. Each expression gives one value, also when the value contains commas. To give more than one value from an expression, return an array. Reference them in your query as ? marks.",
      showWhen: { operation: ["executeQuery"] },
    }),
  replaceEmptyStrings: z
    .boolean()
    .default(false)
    .meta({
      ...option("Replace Empty Strings with NULL"),
      description:
        "Whether to replace empty strings with NULL in input, could be useful when data come from spreadsheet",
      showWhen: { operation: ["executeQuery"] },
    }),
});

type Config = z.output<typeof config>;

export function buildQueries(
  cfg: Config,
  items: Row[],
  scope: Record<string, unknown>,
): { query: string; values: Param[] }[] {
  if (!cfg.query) throw new Error("Write a query");
  return items.map((_, i) => {
    const itemScope = { ...scope, $item: items[i], $json: items[i], $index: i };
    const rendered = resolveTemplate(cfg.query, itemScope);
    return {
      query: typeof rendered === "string" ? rendered : String(rendered ?? ""),
      values: queryParameterValues(cfg.queryReplacement, (expression) =>
        resolveTemplate(expression, itemScope),
      ),
    };
  });
}

export default defineNode({
  type: "duckdb.database",
  label: "DuckDB",
  description: "Run SQL queries on DuckDB",
  category: "integration",
  app: "DuckDB",
  actions: [{ label: "Execute a SQL query", config: { operation: "executeQuery" } }],
  icon: "Database01Icon",
  iconUrl: DUCKDB_ICON,
  config,
  defaultConfig: { operation: "executeQuery", query: "" },
  rawConfigKeys: ["query", "queryReplacement"],
  credentialTypes: DUCKDB_CREDENTIAL_TYPES,
  ports: { in: ["in"], out: ["out"] },
  subtitle: (cfg) => (typeof cfg.operation === "string" ? cfg.operation : undefined),
  async run({ config: cfg, input, credential, scope, signal }) {
    const original = toItems(input);
    if (original.length === 0) return { port: "out", data: [] };
    const items = cfg.replaceEmptyStrings ? original.map(replaceEmptyStrings) : original;
    const queries = buildQueries(cfg, items, scope);

    const { DuckDBInstance } = await import("@duckdb/node-api");
    const path = text(credential?.data.path) ?? ":memory:";
    const instance = await DuckDBInstance.create(path);
    const connection = await instance.connect();
    const abort = () => {
      try {
        connection.interrupt();
      } catch {
        // The connection may already be closed.
      }
    };
    signal.addEventListener("abort", abort, { once: true });
    try {
      const rows: Row[] = [];
      for (const { query, values } of queries) {
        if (signal.aborted) throw new Error("The operation was aborted");
        const result = await connection.runAndReadAll(query, values);
        const columns = result.columnNames();
        if (columns.length === 0) {
          const changed = rowsChanged(result);
          rows.push(
            changed === undefined ? { success: true } : { success: true, rowsAffected: changed },
          );
        } else {
          rows.push(...normalizeRows(result.getRowObjects() as Row[]));
        }
      }
      return { port: "out", data: rows };
    } finally {
      signal.removeEventListener("abort", abort);
      try {
        connection.disconnectSync();
      } catch {
        // Ignore close errors after abort or failure.
      }
      try {
        instance.closeSync();
      } catch {
        // Ignore close errors after abort or failure.
      }
    }
  },
});
