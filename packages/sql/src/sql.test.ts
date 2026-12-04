// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { credentialTypes, nodes } from "./index";
import {
  buildQuery,
  type MysqlRunner,
  mysqlOptions,
  postgresOptions,
  queryParameterValues,
  runMysqlQuery,
  runPostgresQuery,
  SQL_CREDENTIAL_TYPE,
  sqlDriver,
} from "./sql";

const credential = credentialTypes[0];
assert.ok(credential);

const node = nodes.find((entry) => entry.type === "sql.query");
assert.ok(node);

const parseConfig = (value: Record<string, unknown>) =>
  node.config.parse(value) as {
    operation: "executeQuery";
    query: string;
    queryParameters?: string;
    timeoutMs: number;
  };

describe("sql credential", () => {
  it("has the expected type and secret fields", () => {
    assert.equal(credential.type, SQL_CREDENTIAL_TYPE);
    assert.deepEqual(credential.secretFields, ["password", "connectionString"]);
  });

  it("accepts host-based and connectionString-based credentials", () => {
    const hostResult = credential.fields.safeParse({
      driver: "postgres",
      host: "db.example.com",
      user: "postgres",
      password: "secret",
    });
    assert.equal(hostResult.success, true);

    const stringResult = credential.fields.safeParse({
      driver: "mysql",
      connectionString: "mysql://user:pass@db.example.com:3306/app",
    });
    assert.equal(stringResult.success, true);
  });

  it("rejects credentials without host or connectionString", () => {
    const result = credential.fields.safeParse({ driver: "postgres", database: "app" });
    assert.equal(result.success, false);
    const message = result.success ? "" : result.error.issues.map((i) => i.message).join("; ");
    assert.match(message, /host|connectionString/);
  });
});

describe("sqlDriver", () => {
  it("returns the driver from a valid credential", () => {
    assert.equal(
      sqlDriver({ type: SQL_CREDENTIAL_TYPE, data: { driver: "postgres" } }),
      "postgres",
    );
    assert.equal(sqlDriver({ type: SQL_CREDENTIAL_TYPE, data: { driver: "mysql" } }), "mysql");
  });

  it("rejects missing or unsupported drivers", () => {
    assert.throws(() => sqlDriver(null), /Pick a SQL credential/);
    assert.throws(
      () => sqlDriver({ type: SQL_CREDENTIAL_TYPE, data: { driver: "sqlite" } }),
      /supported driver/,
    );
  });
});

describe("postgresOptions", () => {
  it("maps host-based credentials with defaults", () => {
    const args = postgresOptions({
      type: SQL_CREDENTIAL_TYPE,
      data: { driver: "postgres", host: "db.example.com" },
    });
    assert.equal(args.connectionString, undefined);
    assert.equal(args.options.host, "db.example.com");
    assert.equal(args.options.port, 5432);
    assert.equal(args.options.database, "postgres");
    assert.equal(args.options.username, "postgres");
    assert.equal(args.options.max, 1);
  });

  it("maps SSL and timeout options", () => {
    const args = postgresOptions(
      {
        type: SQL_CREDENTIAL_TYPE,
        data: {
          driver: "postgres",
          host: "db.example.com",
          ssl: "require",
          allowUnauthorizedCerts: "true",
          port: "5433",
          database: "app",
          user: "alice",
          password: "secret",
        },
      },
      { timeoutMs: 5000 },
    );
    assert.deepEqual(args.options.ssl, { rejectUnauthorized: false });
    assert.equal(args.options.connect_timeout, 5);
    assert.equal(args.options.port, 5433);
    assert.equal(args.options.database, "app");
    assert.equal(args.options.username, "alice");
    assert.equal(args.options.password, "secret");
  });

  it("returns connectionString when provided", () => {
    const args = postgresOptions({
      type: SQL_CREDENTIAL_TYPE,
      data: { driver: "postgres", connectionString: "postgres://u:p@h:5432/db" },
    });
    assert.equal(args.connectionString, "postgres://u:p@h:5432/db");
  });
});

describe("mysqlOptions", () => {
  it("maps host-based credentials with defaults", () => {
    const options = mysqlOptions({
      type: SQL_CREDENTIAL_TYPE,
      data: { driver: "mysql", host: "db.example.com" },
    });
    assert.ok(typeof options === "object");
    assert.equal(options.host, "db.example.com");
    assert.equal(options.port, 3306);
    assert.equal(options.connectTimeout, 30_000);
  });

  it("maps SSL and credentials", () => {
    const options = mysqlOptions(
      {
        type: SQL_CREDENTIAL_TYPE,
        data: {
          driver: "mysql",
          host: "db.example.com",
          port: "3307",
          database: "app",
          user: "alice",
          password: "secret",
          ssl: "require",
        },
      },
      { timeoutMs: 5000 },
    );
    assert.ok(typeof options === "object");
    assert.equal(options.port, 3307);
    assert.equal(options.database, "app");
    assert.equal(options.user, "alice");
    assert.equal(options.password, "secret");
    assert.deepEqual(options.ssl, { rejectUnauthorized: true });
    assert.equal(options.connectTimeout, 5000);
  });

  it("returns connectionString when provided", () => {
    const options = mysqlOptions({
      type: SQL_CREDENTIAL_TYPE,
      data: { driver: "mysql", connectionString: "mysql://u:p@h:3306/db" },
    });
    assert.equal(options, "mysql://u:p@h:3306/db");
  });
});

describe("queryParameterValues", () => {
  it("splits comma-separated plain values", () => {
    assert.deepEqual(
      queryParameterValues("a, b, 3", () => undefined),
      ["a", "b", "3"],
    );
  });

  it("resolves expressions and expands arrays", () => {
    const scope = { $json: { id: 7, tags: ["a", "b"] } };
    const values = queryParameterValues("={{ $json.id }},={{ $json.tags }}", (expr) => {
      if (expr === "{{ $json.id }}") return scope.$json.id;
      if (expr === "{{ $json.tags }}") return scope.$json.tags;
      return undefined;
    });
    assert.deepEqual(values, [7, "a", "b"]);
  });
});

describe("buildQuery", () => {
  it("resolves query templates and parameter expressions", () => {
    const query = buildQuery("SELECT * FROM users WHERE id = $1", "={{ $json.id }}", {
      $json: { id: 42 },
      $item: { id: 42 },
      $index: 0,
    });
    assert.equal(query.query, "SELECT * FROM users WHERE id = $1");
    assert.deepEqual(query.values, [42]);
  });
});

describe("runPostgresQuery", () => {
  it("returns rows from a postgres runner", async () => {
    const calls: Array<{ query: string; values: unknown[] }> = [];
    const runner = {
      async unsafe(query: string, values: unknown[]) {
        calls.push({ query, values });
        return [{ id: 1 }];
      },
    } as unknown as Parameters<typeof runPostgresQuery>[0];
    const rows = await runPostgresQuery(runner, { query: "SELECT 1", values: [] });
    assert.deepEqual(rows, [{ id: 1 }]);
    assert.equal(calls.length, 1);
  });
});

describe("runMysqlQuery", () => {
  it("returns rows and result headers from a mysql runner", async () => {
    const calls: Array<{ query: string; values: unknown[] }> = [];
    const runner: MysqlRunner = {
      async query(query, values) {
        calls.push({ query, values });
        if (query.startsWith("SELECT")) return [[{ id: 1 }], []];
        return [{ affectedRows: 1, insertId: 0 }, []];
      },
    };

    const rows = await runMysqlQuery(runner, { query: "SELECT 1", values: [] });
    assert.deepEqual(rows, [{ id: 1 }]);
    const header = await runMysqlQuery(runner, { query: "UPDATE t SET a=1", values: [] });
    assert.deepEqual(header, [{ affectedRows: 1, insertId: 0 }]);
    assert.equal(calls.length, 2);
  });
});

describe("sql node", () => {
  it("exports the node and credential", () => {
    assert.equal(nodes.length, 1);
    assert.equal(credentialTypes.length, 1);
    assert.equal(node.credentialTypes?.[0], SQL_CREDENTIAL_TYPE);
  });

  it("parses config and has executeQuery action", () => {
    const cfg = parseConfig({});
    assert.equal(cfg.operation, "executeQuery");
    assert.equal(cfg.timeoutMs, 30_000);
    assert.equal(node.actions?.length, 1);
  });
});
