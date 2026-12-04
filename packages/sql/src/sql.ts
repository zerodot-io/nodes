// SPDX-License-Identifier: AGPL-3.0-only
import { isRecord, type ResolvedCredential, resolveTemplate } from "@zerodot/node-sdk";
import type { ConnectionOptions as MysqlConnectionOptions } from "mysql2/promise";
import type { Options as PostgresOptions, PostgresType, Sql } from "postgres";

export const SQL_CREDENTIAL_TYPE = "sql.connection";
export const SQL_DRIVERS = ["postgres", "mysql"] as const;
export type SqlDriver = (typeof SQL_DRIVERS)[number];

export type SqlParam = string | number | boolean | null;
export type SqlRow = Record<string, unknown>;

export type SqlQuery = { query: string; values: SqlParam[] };

export type SqlConnectionOptions = {
  timeoutMs?: number;
};

type TextValue = string | undefined;
const text = (value: unknown): TextValue =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

/** The selected driver from a SQL credential. */
export function sqlDriver(credential: ResolvedCredential | null): SqlDriver {
  if (credential?.type !== SQL_CREDENTIAL_TYPE) throw new Error("Pick a SQL credential");
  const driver = text(credential.data.driver);
  if (driver === "postgres" || driver === "mysql") return driver;
  throw new Error("The credential has no supported driver");
}

function requireHostOrConnectionString(data: Record<string, unknown>): void {
  if (text(data.host) || text(data.connectionString)) return;
  throw new Error('The credential needs a "host" or "connectionString"');
}

export type PostgresConnectionArgs = {
  connectionString?: string;
  options: PostgresOptions<Record<string, PostgresType>>;
};

/** Postgres connection settings from a generic SQL credential. */
export function postgresOptions(
  credential: ResolvedCredential | null,
  options: SqlConnectionOptions = {},
): PostgresConnectionArgs {
  if (credential?.type !== SQL_CREDENTIAL_TYPE) throw new Error("Pick a SQL credential");
  const { data } = credential;
  if (sqlDriver(credential) !== "postgres")
    throw new Error("The credential driver is not postgres");
  requireHostOrConnectionString(data);

  const timeoutSeconds = Math.max(1, Math.ceil((options.timeoutMs ?? 30_000) / 1000));
  const connectionString = text(data.connectionString);
  const pgOptions: PostgresOptions<Record<string, PostgresType>> = {
    max: 1,
    idle_timeout: 1,
    connect_timeout: timeoutSeconds,
    onnotice: () => {},
    types: {
      json: {
        to: 114,
        from: [114, 3802],
        serialize: (x: unknown) => (typeof x === "string" ? x : JSON.stringify(x)),
        parse: (x: string) => JSON.parse(x) as unknown,
      },
      date: {
        to: 1082,
        from: [1082],
        serialize: (x: unknown) => String(x),
        parse: (x: string) => x,
      },
    },
  };

  const ssl = text(data.ssl) ?? "disable";
  if (ssl !== "disable" && ssl !== "require") throw new Error(`Unknown SSL mode "${ssl}"`);
  if (data.allowUnauthorizedCerts === "true") pgOptions.ssl = { rejectUnauthorized: false };
  else if (ssl === "require") pgOptions.ssl = { rejectUnauthorized: true };

  if (connectionString) return { connectionString, options: pgOptions };

  const host = text(data.host);
  if (!host) throw new Error('The credential has no "host"');
  pgOptions.host = host;
  pgOptions.port = text(data.port) ? Number(data.port) : 5432;
  pgOptions.database = text(data.database) ?? "postgres";
  pgOptions.username = text(data.user) ?? "postgres";
  const password = text(data.password);
  if (password) pgOptions.password = password;
  return { options: pgOptions };
}

/** MySQL connection settings from a generic SQL credential. */
export function mysqlOptions(
  credential: ResolvedCredential | null,
  options: SqlConnectionOptions = {},
): MysqlConnectionOptions | string {
  if (credential?.type !== SQL_CREDENTIAL_TYPE) throw new Error("Pick a SQL credential");
  const { data } = credential;
  if (sqlDriver(credential) !== "mysql") throw new Error("The credential driver is not mysql");
  requireHostOrConnectionString(data);

  const connectionString = text(data.connectionString);
  if (connectionString) return connectionString;

  const host = text(data.host);
  if (!host) throw new Error('The credential has no "host"');
  const ssl = text(data.ssl) ?? "disable";
  if (ssl !== "disable" && ssl !== "require") throw new Error(`Unknown SSL mode "${ssl}"`);

  const connection: MysqlConnectionOptions = {
    host,
    port: text(data.port) ? Number(data.port) : 3306,
    connectTimeout: options.timeoutMs ?? 30_000,
    supportBigNumbers: true,
    bigNumberStrings: true,
    dateStrings: true,
  };
  const database = text(data.database);
  const user = text(data.user);
  const password = text(data.password);
  if (database) connection.database = database;
  if (user) connection.user = user;
  if (password) connection.password = password;
  if (data.allowUnauthorizedCerts === "true") connection.ssl = { rejectUnauthorized: false };
  else if (ssl === "require") connection.ssl = { rejectUnauthorized: true };
  return connection;
}

/** The editor imports this package for the node catalog. Drivers load on first use. */
export async function loadPostgres() {
  return (await import("postgres")).default;
}

export async function loadMysql() {
  return await import("mysql2/promise");
}

export function toParam(value: unknown): SqlParam {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  return JSON.stringify(value);
}

const getResolvables = (value: string): string[] => value.match(/\{\{[\s\S]*?\}\}/g) ?? [];

/** Comma-separated values, unless the text contains expressions. */
export function stringToArray(value: string): string[] {
  return value
    .split(",")
    .filter((entry) => entry)
    .map((entry) => entry.trim());
}

/**
 * Query parameter values for one item. Each `{{ ... }}` expression gives one value. An expression
 * that returns an array gives one value for each element. Without expressions, commas split values.
 */
export function queryParameterValues(
  raw: string | undefined,
  evaluate: (expression: string) => unknown,
): SqlParam[] {
  if (!raw) return [];
  const resolvables = getResolvables(raw);
  if (resolvables.length === 0) return stringToArray(raw).map(toParam);

  const values: SqlParam[] = [];
  for (const resolvable of resolvables) {
    const evaluated = evaluate(resolvable);
    if (Array.isArray(evaluated)) {
      for (const element of evaluated) values.push(toParam(element));
    } else {
      values.push(toParam(evaluated));
    }
  }
  return values;
}

function rowsOfResult(result: unknown): SqlRow[] {
  if (Array.isArray(result)) {
    if (result.length > 0 && Array.isArray(result[0])) return (result as SqlRow[][]).flat();
    return result as SqlRow[];
  }
  if (isRecord(result)) return [{ ...result }];
  return [{ success: true }];
}

/** Run a parameterized query against Postgres. */
export async function runPostgresQuery(
  runner: Pick<Sql, "unsafe">,
  { query, values }: SqlQuery,
): Promise<SqlRow[]> {
  const result = (await runner.unsafe(query, values)) as unknown;
  return rowsOfResult(result);
}

/** The part of a MySQL connection the node uses. */
export type MysqlRunner = {
  query(sql: string, values: unknown[]): Promise<[unknown, unknown]>;
};

/** Run a parameterized query against MySQL. */
export async function runMysqlQuery(
  connection: MysqlRunner,
  { query, values }: SqlQuery,
): Promise<SqlRow[]> {
  const [result] = await connection.query(query, values);
  if (Array.isArray(result)) return result as SqlRow[];
  if (isRecord(result)) return [{ ...result }];
  return [{ success: true }];
}

/** Build one query for an item scope. */
export function buildQuery(
  query: string,
  queryParameters: string | undefined,
  scope: Record<string, unknown>,
): SqlQuery {
  const rendered = resolveTemplate(query, scope);
  return {
    query: typeof rendered === "string" ? rendered : String(rendered ?? ""),
    values: queryParameterValues(queryParameters, (expression) =>
      resolveTemplate(expression, scope),
    ),
  };
}
