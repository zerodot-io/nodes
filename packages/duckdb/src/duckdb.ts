// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, isRecord, resolveTemplate, toItems } from "@zerodot/node-sdk";
import { z } from "zod";
import { DUCKDB_ICON } from "./icon";

export const DUCKDB_CREDENTIAL_TYPES = ["duckdb"];

const OPERATIONS = ["executeQuery"] as const;

type Param = string | number | boolean | null;
type Row = Record<string, unknown>;

/**
 * The parts of a query text that matter for expressions. At each position the first alternative
 * that matches wins, so a `{{`, `?` or `$1` inside a string, name or comment is part of that
 * token. An unterminated string, name or comment runs to the end of the text.
 */
const QUERY_TOKEN =
  /(?<expression>\{\{[\s\S]*?\}\})|(?<quoted>(?<![\w$\u0080-\uffff])[eE]'(?:[^'\\]|''|\\(?:[\s\S]|$))*(?:'|$)|'(?:[^']|'')*(?:'|$)|"(?:[^"]|"")*(?:"|$))|(?<dollar>(?<![\w$\u0080-\uffff])\$(?:[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*)?\$)|(?<comment>--[^\n\r]*)|(?<block>\/\*)|(?<numbered>(?<![\w$\u0080-\uffff])\$\d+)|(?<mark>\?)/g;

/** The whole query is one expression, so the expression gives the SQL text. */
const WHOLE_EXPRESSION = /^\s*(\{\{(?:(?!\}\})[\s\S])*\}\})\s*;?\s*$/;

type Token = {
  kind: "expression" | "quoted" | "comment" | "numbered" | "mark";
  at: number;
  text: string;
};

/** The end of a block comment. These comments can be nested. */
function blockCommentEnd(query: string, from: number): number {
  const edge = /\/\*|\*\//g;
  edge.lastIndex = from;
  let depth = 1;
  while (depth > 0) {
    const match = edge.exec(query);
    if (!match) return query.length;
    depth += match[0] === "/*" ? 1 : -1;
  }
  return edge.lastIndex;
}

function queryTokens(query: string): Token[] {
  const pattern = new RegExp(QUERY_TOKEN);
  const tokens: Token[] = [];
  for (let match = pattern.exec(query); match; match = pattern.exec(query)) {
    const groups = match.groups ?? {};
    const at = match.index;
    let end = pattern.lastIndex;
    let kind: Token["kind"] = "comment";
    if (groups.expression) kind = "expression";
    else if (groups.quoted) kind = "quoted";
    else if (groups.numbered) kind = "numbered";
    else if (groups.mark) kind = "mark";
    else if (groups.dollar) {
      kind = "quoted";
      const close = query.indexOf(groups.dollar, end);
      end = close === -1 ? query.length : close + groups.dollar.length;
    } else if (groups.block) end = blockCommentEnd(query, end);
    pattern.lastIndex = end;
    tokens.push({ kind, at, text: query.slice(at, end) });
  }
  return tokens;
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

/** The `{{ }}` parts of a text. */
const getResolvables = (value: string): string[] => value.match(/\{\{[\s\S]*?\}\}/g) ?? [];

/**
 * Values for `?` marks when no expression is used. Commas split it. Empty entries are dropped
 * before the spaces are removed, so "a, , b" gives "a" and "b".
 */
function stringToArray(value: string): string[] {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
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
 * The query text as SQL, and the values in order. An expression in the query text is not written
 * into the SQL. It becomes a placeholder, and its value is bound. An array gives one placeholder
 * for each element. An empty array gives NULL. A `?` mark that is written in the query takes the
 * next Query Parameter. When the query uses `$1` marks and no `?` mark, expressions are numbered
 * after the Query Parameters. An expression inside quotes or a name is refused, and one inside a
 * comment is left as it is. When the whole query is one expression, its value is the SQL.
 */
export function bindQuery(
  query: string,
  parameters: Param[],
  evaluate: (expression: string) => unknown,
): { query: string; values: Param[] } {
  const whole = WHOLE_EXPRESSION.exec(query)?.[1];
  if (whole) {
    const rendered = evaluate(whole);
    if (typeof rendered !== "string" || !rendered.trim()) {
      throw new Error("The expression in Query did not give SQL text");
    }
    return { query: rendered, values: parameters };
  }

  const tokens = queryTokens(query);
  const numbered =
    tokens.some((token) => token.kind === "numbered") &&
    !tokens.some((token) => token.kind === "mark");
  let sql = "";
  let last = 0;
  let next = 0;
  const values: Param[] = [];
  const inline: Param[] = [];
  for (const token of tokens) {
    sql += query.slice(last, token.at);
    last = token.at + token.text.length;
    if (token.kind === "expression") {
      const bound = expressionValues(evaluate(token.text));
      if (bound.length === 0) sql += "NULL";
      for (const [index, value] of bound.entries()) {
        if (index > 0) sql += ", ";
        if (numbered) {
          inline.push(value);
          sql += `$${parameters.length + inline.length}`;
        } else {
          values.push(value);
          sql += "?";
        }
      }
      continue;
    }
    if (token.kind === "quoted" && /\{\{[\s\S]*?\}\}/.test(token.text)) {
      throw new Error(
        "An expression cannot be inside quotes or a name. Move it out and use a ? mark instead",
      );
    }
    if (token.kind === "mark" && next < parameters.length) values.push(parameters[next++] as Param);
    sql += token.text;
  }
  sql += query.slice(last);
  if (numbered) return { query: sql, values: [...parameters, ...inline] };
  // Parameters that no ? mark takes stay at the end, so DuckDB reports the mismatch as before.
  values.push(...parameters.slice(next));
  return { query: sql, values };
}

/** Bind values for one expression in the query text. An array gives one value for each element. */
function expressionValues(evaluated: unknown): Param[] {
  return Array.isArray(evaluated)
    ? evaluated.map((element) => toParam(element))
    : [toParam(evaluated)];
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

/**
 * A result value made safe for JSON. DuckDB wrapper objects are checked first, by their shape:
 * a BLOB is base64 text, a LIST or ARRAY is an array, a STRUCT is an object, and a MAP is an
 * object with its keys as text. Other DuckDB values (DATE, TIMESTAMP, DECIMAL, and so on) have
 * their own text form, which is used.
 */
export function normalizeValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return Buffer.from(value).toString("base64");
  if (Array.isArray(value)) return value.map((entry) => normalizeValue(entry));
  if (typeof value === "object") {
    if (isPlainObject(value)) {
      return Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [key, normalizeValue(entry)]),
      );
    }
    const wrapper = value as Record<string, unknown>;
    if (wrapper.bytes instanceof Uint8Array) return Buffer.from(wrapper.bytes).toString("base64");
    if (Array.isArray(wrapper.items)) return wrapper.items.map((entry) => normalizeValue(entry));
    if (Array.isArray(wrapper.entries)) {
      return Object.fromEntries(
        (wrapper.entries as { key: unknown; value: unknown }[]).map((entry) => [
          String(normalizeValue(entry.key)),
          normalizeValue(entry.value),
        ]),
      );
    }
    if (isRecord(wrapper.entries)) {
      return Object.fromEntries(
        Object.entries(wrapper.entries).map(([key, entry]) => [key, normalizeValue(entry)]),
      );
    }
    // A DuckDB value with its own text form, such as DATE, TIMESTAMP or DECIMAL.
    if (wrapper.toString !== Object.prototype.toString) return String(value);
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, normalizeValue(entry)]),
    );
  }
  return String(value);
}

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
    const evaluate = (expression: string) => resolveTemplate(expression, itemScope);
    const parameters = queryParameterValues(cfg.queryReplacement, evaluate);
    return bindQuery(cfg.query, parameters, evaluate);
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
