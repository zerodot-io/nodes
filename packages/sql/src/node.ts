// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, toItems } from "@zerodot/node-sdk";
import { z } from "zod";
import { SQL_ICON } from "./icon";
import {
  buildQuery,
  loadMysql,
  loadPostgres,
  mysqlOptions,
  postgresOptions,
  runMysqlQuery,
  runPostgresQuery,
  SQL_CREDENTIAL_TYPE,
  type SqlRow,
  sqlDriver,
} from "./sql";

const OPERATIONS = ["executeQuery"] as const;

const option = (title: string) => ({ option: true, title });

const config = z.object({
  operation: z
    .enum(OPERATIONS)
    .default("executeQuery")
    .meta({
      title: "Operation",
      labels: { executeQuery: "Execute Query" },
      hints: { executeQuery: "Execute a SQL query" },
    }),
  query: z.string().default("").meta({
    title: "Query",
    ui: "code",
    placeholder: "e.g. SELECT id, name FROM users WHERE id = $1",
    description:
      "The SQL query to execute. Use parameterized placeholders for values: $1, $2 for Postgres or ? for MySQL.",
    requiredWhenShown: true,
  }),
  queryParameters: z
    .string()
    .optional()
    .meta({
      ...option("Query Parameters"),
      placeholder: "e.g. {{ $json.id }},active",
      description:
        "Comma-separated values or expressions to bind as query parameters. Each {{ ... }} expression produces one value; an expression that returns an array produces one value per element. Use $1, $2, ... in Postgres queries or ? in MySQL queries.",
    }),
  timeoutMs: z
    .number()
    .int()
    .min(1)
    .max(300_000)
    .default(30_000)
    .meta({
      ...option("Timeout"),
      title: "Timeout (ms)",
      description: "Maximum time in milliseconds to wait for the connection and query.",
    }),
});

type Config = z.output<typeof config>;

async function executePostgres(
  cfg: Config,
  queries: ReturnType<typeof buildQuery>[],
  credential: Parameters<typeof postgresOptions>[0],
  signal: AbortSignal,
): Promise<SqlRow[]> {
  const postgres = await loadPostgres();
  const args = postgresOptions(credential, { timeoutMs: cfg.timeoutMs });
  const sql = args.connectionString
    ? postgres(args.connectionString, args.options)
    : postgres(args.options);
  const abort = () => void sql.end({ timeout: 0 });
  signal.addEventListener("abort", abort, { once: true });
  try {
    const rows: SqlRow[] = [];
    for (const [index, query] of queries.entries()) {
      try {
        rows.push(...(await runPostgresQuery(sql, query)));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(queries.length > 1 ? `${message} (item ${index})` : message, {
          cause: error,
        });
      }
    }
    return rows;
  } finally {
    signal.removeEventListener("abort", abort);
    await sql.end({ timeout: 5 });
  }
}

async function executeMysql(
  cfg: Config,
  queries: ReturnType<typeof buildQuery>[],
  credential: Parameters<typeof mysqlOptions>[0],
  signal: AbortSignal,
): Promise<SqlRow[]> {
  const mysql = await loadMysql();
  const options = mysqlOptions(credential, { timeoutMs: cfg.timeoutMs });
  const connection =
    typeof options === "string"
      ? await mysql.createConnection(options)
      : await mysql.createConnection(options);
  const abort = () => connection.destroy();
  signal.addEventListener("abort", abort, { once: true });
  try {
    const rows: SqlRow[] = [];
    for (const [index, query] of queries.entries()) {
      try {
        rows.push(...(await runMysqlQuery(connection, query)));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(queries.length > 1 ? `${message} (item ${index})` : message, {
          cause: error,
        });
      }
    }
    return rows;
  } finally {
    signal.removeEventListener("abort", abort);
    await connection.end().catch(() => connection.destroy());
  }
}

export default defineNode({
  type: "sql.query",
  label: "SQL",
  description: "Run parameterized SQL queries on Postgres or MySQL databases",
  category: "integration",
  app: "SQL",
  actions: [{ label: "Execute a SQL query", config: { operation: "executeQuery" } }],
  icon: "Database01Icon",
  iconUrl: SQL_ICON,
  config,
  defaultConfig: { operation: "executeQuery", query: "", timeoutMs: 30_000 },
  rawConfigKeys: ["query", "queryParameters"],
  credentialTypes: [SQL_CREDENTIAL_TYPE],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (cfg) => (typeof cfg.operation === "string" ? cfg.operation : undefined),
  async run({ config: cfg, input, credential, scope, signal }) {
    const items = toItems(input);
    if (items.length === 0) return { port: "out", data: [] };
    if (!cfg.query.trim()) throw new Error("Write a query");

    const driver = sqlDriver(credential);
    const queries = items.map((item, index) =>
      buildQuery(
        cfg.query,
        cfg.queryParameters,
        { ...scope, $item: item, $json: item, $index: index },
        driver,
      ),
    );

    const timeoutSignal = AbortSignal.timeout(cfg.timeoutMs);
    const combined = AbortSignal.any([signal, timeoutSignal]);
    const rows =
      driver === "postgres"
        ? await executePostgres(cfg, queries, credential, combined)
        : await executeMysql(cfg, queries, credential, combined);

    return { port: "out", data: rows };
  },
});
