// SPDX-License-Identifier: AGPL-3.0-only
import { isRecord, type ResolvedCredential, resolveTemplate } from "@zerodot/node-sdk";
import type { ConnectionOptions as MysqlConnectionOptions } from "mysql2/promise";
import type { Options as PostgresOptions, PostgresType, Sql } from "postgres";

export const SQL_CREDENTIAL_TYPE = "sql.connection";
export const SQL_DRIVERS = ["postgres", "mysql"] as const;
export type SqlDriver = (typeof SQL_DRIVERS)[number];

export type SqlParam = string | number | boolean | null;
export type SqlRow = Record<string, unknown>;

/** A `?` or `??` mark in a MySQL query that takes a value. */
export type SqlPlaceholder = { at: number; length: number; identifier: boolean };

export type SqlQuery = { query: string; values: SqlParam[]; placeholders?: SqlPlaceholder[] };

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

  const ssl = text(data.ssl) ?? "disable";
  if (ssl !== "disable" && ssl !== "require") throw new Error(`Unknown SSL mode "${ssl}"`);
  const tls =
    data.allowUnauthorizedCerts === "true"
      ? { rejectUnauthorized: false }
      : ssl === "require"
        ? { rejectUnauthorized: true }
        : undefined;

  const connectionString = text(data.connectionString);
  // mysql2 reads the URI. The explicit ssl option is kept over any ssl value in the URI.
  if (connectionString) return tls ? { uri: connectionString, ssl: tls } : connectionString;

  const host = text(data.host);
  if (!host) throw new Error('The credential has no "host"');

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
  if (tls) connection.ssl = tls;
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

/**
 * Comma-separated values, unless the text contains expressions. Empty entries are dropped before
 * the spaces are removed, so "a, , b" gives "a" and "b".
 */
export function stringToArray(value: string): string[] {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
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
  escape(value: unknown): string;
  escapeId(value: string): string;
};

/** Put the escaped values at their places. The driver escapes each value. */
function fillPlaceholders(
  connection: MysqlRunner,
  query: string,
  values: SqlParam[],
  placeholders: SqlPlaceholder[],
): string {
  let sql = "";
  let last = 0;
  placeholders.forEach(({ at, length, identifier }, index) => {
    const value = values[index] as SqlParam;
    sql += query.slice(last, at);
    sql += identifier ? connection.escapeId(String(value)) : connection.escape(value);
    last = at + length;
  });
  return sql + query.slice(last);
}

/** Run a parameterized query against MySQL. */
export async function runMysqlQuery(
  connection: MysqlRunner,
  { query, values, placeholders }: SqlQuery,
): Promise<SqlRow[]> {
  const [result] = placeholders
    ? await connection.query(fillPlaceholders(connection, query, values, placeholders), [])
    : await connection.query(query, values);
  if (Array.isArray(result)) return result as SqlRow[];
  if (isRecord(result)) return [{ ...result }];
  return [{ success: true }];
}

/**
 * The parts of a query text that matter for expressions. At each position the first alternative
 * that matches wins, so a `{{` or `?` inside a string, name or comment is part of that token.
 * An unterminated string, name or comment runs to the end of the text.
 */
const POSTGRES_TOKEN =
  /(?<expression>\{\{[\s\S]*?\}\})|(?<quoted>(?<![\w$\u0080-\uffff])[eE]'(?:[^'\\]|''|\\(?:[\s\S]|$))*(?:'|$)|'(?:[^']|'')*(?:'|$)|"(?:[^"]|"")*(?:"|$))|(?<dollar>(?<![\w$\u0080-\uffff])\$(?:[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*)?\$)|(?<comment>--[^\n\r]*)|(?<block>\/\*)/g;
const MYSQL_TOKEN =
  /(?<expression>\{\{[\s\S]*?\}\})|(?<quoted>'(?:[^'\\]|''|\\(?:[\s\S]|$))*(?:'|$)|"(?:[^"\\]|""|\\(?:[\s\S]|$))*(?:"|$)|`(?:[^`]|``)*(?:`|$))|(?<comment>#[^\n]*|--(?=\s|$)[^\n]*|\/\*(?![!+])[\s\S]*?(?:\*\/|$))|(?<mark>\?+)/g;

type Token = { kind: "expression" | "quoted" | "comment" | "mark"; at: number; text: string };

/** The end of a Postgres block comment. These comments can be nested. */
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

function queryTokens(query: string, driver: SqlDriver): Token[] {
  const pattern = new RegExp(driver === "postgres" ? POSTGRES_TOKEN : MYSQL_TOKEN);
  const tokens: Token[] = [];
  for (let match = pattern.exec(query); match; match = pattern.exec(query)) {
    const groups = match.groups ?? {};
    const at = match.index;
    let end = pattern.lastIndex;
    let kind: Token["kind"] = "comment";
    if (groups.expression) kind = "expression";
    else if (groups.quoted) kind = "quoted";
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

/** The values of one expression in the query text. An array gives one value for each element. */
function expressionValues(evaluated: unknown): SqlParam[] {
  return Array.isArray(evaluated)
    ? evaluated.map((element) => toParam(element))
    : [toParam(evaluated)];
}

/** The whole query is one expression, so the expression gives the SQL text. */
const WHOLE_EXPRESSION = /^\s*(\{\{(?:(?!\}\})[\s\S])*\}\})\s*;?\s*$/;

/**
 * The query text as SQL, with the values. An expression in the query text is not written into the
 * SQL. It becomes a placeholder, and its value is bound. An array gives one placeholder for each
 * element. An empty array gives NULL. Postgres numbers the expression values after the Query
 * Parameters, so `$1` in the text still means the first Query Parameter. MySQL `?` marks and
 * expressions take values in order. An expression inside quotes or a name is refused, and one
 * inside a comment is left as it is. When the whole query is one expression, its value is the SQL.
 *
 * For MySQL with expressions, `placeholders` says where each value goes. The driver's own search
 * for `?` marks reads comments and double quotes differently, so it is not used then.
 */
export function bindQuery(
  query: string,
  parameters: SqlParam[],
  evaluate: (expression: string) => unknown,
  driver: SqlDriver,
): SqlQuery {
  const whole = WHOLE_EXPRESSION.exec(query)?.[1];
  if (whole) {
    const rendered = evaluate(whole);
    if (typeof rendered !== "string" || !rendered.trim()) {
      throw new Error("The expression in Query did not give SQL text");
    }
    return { query: rendered, values: parameters };
  }

  const numbered = driver === "postgres";
  let sql = "";
  let last = 0;
  let next = 0;
  let expressions = 0;
  const inline: SqlParam[] = [];
  const values: SqlParam[] = [];
  const placeholders: SqlPlaceholder[] = [];
  const mark = (value: SqlParam) => {
    placeholders.push({ at: sql.length, length: 1, identifier: false });
    values.push(value);
    sql += "?";
  };
  for (const token of queryTokens(query, driver)) {
    sql += query.slice(last, token.at);
    last = token.at + token.text.length;
    if (token.kind === "expression") {
      expressions += 1;
      const bound = expressionValues(evaluate(token.text));
      if (bound.length === 0) sql += "NULL";
      for (const [index, value] of bound.entries()) {
        if (index > 0) sql += ", ";
        if (numbered) {
          inline.push(value);
          sql += `$${parameters.length + inline.length}`;
        } else mark(value);
      }
      continue;
    }
    if (token.kind === "quoted" && /\{\{[\s\S]*?\}\}/.test(token.text)) {
      throw new Error(
        "An expression cannot be inside quotes or a name. Move it out and use a parameter instead",
      );
    }
    // `?` takes a value, and `??` takes a name. The driver leaves longer runs as they are.
    if (token.kind === "mark" && token.text.length <= 2 && next < parameters.length) {
      placeholders.push({
        at: sql.length,
        length: token.text.length,
        identifier: token.text.length === 2,
      });
      values.push(parameters[next++] as SqlParam);
    }
    sql += token.text;
  }
  sql += query.slice(last);
  if (numbered) return { query: sql, values: [...parameters, ...inline] };
  const all = [...values, ...parameters.slice(next)];
  return expressions > 0 ? { query: sql, values: all, placeholders } : { query: sql, values: all };
}

/** Build one query for an item scope. */
export function buildQuery(
  query: string,
  queryParameters: string | undefined,
  scope: Record<string, unknown>,
  driver: SqlDriver,
): SqlQuery {
  const evaluate = (expression: string) => resolveTemplate(expression, scope);
  const parameters = queryParameterValues(queryParameters, evaluate);
  return bindQuery(query, parameters, evaluate, driver);
}
