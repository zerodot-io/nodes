// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, type ResolvedCredential, resolveTemplate, toItems } from "@zerodot/node-sdk";
import type { IResult, config as MssqlConfig } from "mssql";
import { z } from "zod";
import { MSSQL_ICON } from "./icon";
import { queryParameterValues, type Row } from "./sql-common";

export const MSSQL_CREDENTIAL_TYPES = ["mssql"];

const OPERATIONS = ["executeQuery"] as const;

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

/**
 * The connection settings from an `mssql` credential. Empty means port 1433 and encrypt on.
 * "Allow Unauthorized Certs" encrypts the connection but does not check the certificate.
 */
export function mssqlConfig(
  credential: ResolvedCredential | null,
  options: { connectTimeout?: number; requestTimeout?: number } = {},
): MssqlConfig {
  if (credential?.type !== "mssql") throw new Error("Pick an MSSQL credential");
  const { data } = credential;
  const host = text(data.host);
  if (!host) throw new Error('The credential has no "host"');

  const config: MssqlConfig = {
    server: host,
    port: text(data.port) ? Number(data.port) : 1433,
    options: {
      encrypt: data.encrypt !== "false",
      trustServerCertificate: data.allowUnauthorizedCerts === "true",
    },
    connectionTimeout: (options.connectTimeout ?? 30) * 1000,
    requestTimeout: (options.requestTimeout ?? 30) * 1000,
  };

  const database = text(data.database);
  const user = text(data.user);
  const password = text(data.password);
  if (database) config.database = database;
  if (user) config.user = user;
  if (password) config.password = password;
  return config;
}

/** The editor imports this package for the node catalog. The driver loads on first use. */
export async function loadMssql() {
  const mod = await import("mssql");
  return (mod.default ?? mod) as typeof import("mssql");
}

type MssqlModule = Awaited<ReturnType<typeof loadMssql>>;

export type MssqlQuery = { query: string; values: unknown[] };

/** The rows of one result. A statement without rows gives rowsAffected or `{ success: true }`. */
export function rowsOf(result: IResult<unknown>): Row[] {
  const recordsets = Array.isArray(result.recordsets) ? result.recordsets : [];
  const rows = recordsets.flatMap((recordset) => (Array.isArray(recordset) ? recordset : []));
  if (rows.length > 0) return rows as Row[];

  const affected = Array.isArray(result.rowsAffected) ? result.rowsAffected : [];
  if (affected.length > 0) return affected.map((rowsAffected) => ({ rowsAffected }));

  return [{ success: true }];
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

/** Map driver cancellation and timeout errors to clear messages. */
export function normalizeMssqlError(error: unknown): Error {
  const code = errorCode(error);
  const message = errorMessage(error);
  if (code === "ECANCEL") {
    return new Error(`The query was cancelled: ${message}`, { cause: error });
  }
  if (code === "ETIMEOUT" || code === "ESOCKET" || /timeout/i.test(message)) {
    return new Error(`The query timed out: ${message}`, { cause: error });
  }
  return error instanceof Error ? error : new Error(message, { cause: error });
}

export async function runQueries(
  sql: MssqlModule,
  config: MssqlConfig,
  queries: MssqlQuery[],
  signal: AbortSignal,
): Promise<Row[]> {
  const pool = new sql.ConnectionPool(config);
  let request: ReturnType<typeof pool.request> | undefined;
  const abort = () => {
    try {
      request?.cancel();
    } catch {
      // The driver can throw when there is no active request.
    }
    void pool.close().catch(() => undefined);
  };
  signal.addEventListener("abort", abort, { once: true });
  const rows: Row[] = [];
  let failed = 0;
  try {
    await pool.connect();
    for (const [index, { query, values }] of queries.entries()) {
      failed = index;
      request = pool.request();
      for (const [valueIndex, value] of values.entries()) {
        request.input(`p${valueIndex + 1}`, value);
      }
      const result = await request.query(query);
      rows.push(...rowsOf(result as IResult<unknown>));
    }
  } catch (error) {
    const normalized = normalizeMssqlError(error);
    if (queries.length > 1) {
      throw new Error(`${normalized.message} (item ${failed})`, { cause: normalized });
    }
    throw normalized;
  } finally {
    signal.removeEventListener("abort", abort);
    await pool.close().catch(() => undefined);
  }
  return rows;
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
      placeholder: "e.g. SELECT id, name FROM product WHERE quantity > @p1 AND price <= @p2",
      description:
        "The SQL query to execute. You can use expressions and @p1, @p2, ... to refer to the 'Query Parameters' set in options below.",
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
        "Comma-separated list of the values you want to use as query parameters. Each expression gives one value, also when the value contains commas. To give more than one value from an expression, return an array. Reference them in your query as @p1, @p2, ...",
      showWhen: { operation: ["executeQuery"] },
    }),
  connectionTimeout: z
    .number()
    .min(1)
    .default(30)
    .meta({
      ...option("Connection Timeout"),
      description: "Number of seconds reserved for connecting to the database",
    }),
  requestTimeout: z
    .number()
    .min(1)
    .default(30)
    .meta({
      ...option("Request Timeout"),
      description: "Number of seconds reserved for a query to complete",
    }),
});

type Config = z.output<typeof config>;

/** Builds the queries for the operation. One item gives one query. */
export function buildQueries(
  cfg: Config,
  items: Row[],
  scope: Record<string, unknown>,
): MssqlQuery[] {
  if (!cfg.query) throw new Error("Write a query");
  return items.map((item, i) => {
    try {
      const itemScope = { ...scope, $item: item, $json: item, $index: i };
      const rendered = resolveTemplate(cfg.query, itemScope);
      return {
        query: typeof rendered === "string" ? rendered : String(rendered ?? ""),
        values: queryParameterValues(cfg.queryReplacement, (expression) =>
          resolveTemplate(expression, itemScope),
        ),
      };
    } catch (error) {
      if (!(error instanceof Error) || items.length <= 1) throw error;
      throw new Error(`${error.message} (item ${i})`, { cause: error });
    }
  });
}

export default defineNode({
  type: "mssql.database",
  label: "MSSQL",
  description: "Get, add and update data in Microsoft SQL Server",
  category: "integration",
  app: "MSSQL",
  actions: [{ label: "Execute a SQL query", config: { operation: "executeQuery" } }],
  icon: "Database01Icon",
  iconUrl: MSSQL_ICON,
  config,
  defaultConfig: { operation: "executeQuery" },
  // These keys hold expressions that read one item, so they are resolved once for each item.
  rawConfigKeys: ["query", "queryReplacement"],
  credentialTypes: MSSQL_CREDENTIAL_TYPES,
  ports: { in: ["in"], out: ["out"] },
  subtitle: (cfg) => (typeof cfg.operation === "string" ? cfg.operation : undefined),
  // Each input item gives one query. The output is the list of rows. A statement
  // without rows gives its affected row count, or `{ success: true }`.
  async run({ config: cfg, input, credential, scope, signal }) {
    const items = toItems(input);
    if (items.length === 0) return { port: "out", data: [] };
    const queries = buildQueries(cfg, items, scope);
    const sql = await loadMssql();
    const rows = await runQueries(sql, mssqlConfig(credential, cfg), queries, signal);
    return { port: "out", data: rows };
  },
});
