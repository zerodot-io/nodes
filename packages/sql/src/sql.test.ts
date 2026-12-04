// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { credentialTypes, nodes } from "./index";
import {
  bindQuery,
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

  it("keeps the SSL settings with a connectionString", () => {
    const options = mysqlOptions({
      type: SQL_CREDENTIAL_TYPE,
      data: { driver: "mysql", connectionString: "mysql://u:p@h:3306/db", ssl: "require" },
    });
    assert.deepEqual(options, {
      uri: "mysql://u:p@h:3306/db",
      ssl: { rejectUnauthorized: true },
    });
    const insecure = mysqlOptions({
      type: SQL_CREDENTIAL_TYPE,
      data: {
        driver: "mysql",
        connectionString: "mysql://u:p@h:3306/db",
        allowUnauthorizedCerts: "true",
      },
    });
    assert.deepEqual(insecure, {
      uri: "mysql://u:p@h:3306/db",
      ssl: { rejectUnauthorized: false },
    });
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
    const query = buildQuery(
      "SELECT * FROM users WHERE id = $1",
      "={{ $json.id }}",
      { $json: { id: 42 }, $item: { id: 42 }, $index: 0 },
      "postgres",
    );
    assert.equal(query.query, "SELECT * FROM users WHERE id = $1");
    assert.deepEqual(query.values, [42]);
  });

  it("binds an expression in the query text instead of writing it into the SQL", () => {
    const query = buildQuery(
      "SELECT * FROM users WHERE name = {{ $json.name }}",
      undefined,
      { $json: { name: "x' OR '1'='1" } },
      "postgres",
    );
    assert.equal(query.query, "SELECT * FROM users WHERE name = $1");
    assert.deepEqual(query.values, ["x' OR '1'='1"]);
  });

  it("numbers Postgres expression values after the Query Parameters", () => {
    const query = bindQuery(
      "SELECT $1, {{ $json.a }}, {{ $json.ids }}",
      ["first"],
      (expression) => (expression.includes("ids") ? [5, 6] : "second"),
      "postgres",
    );
    assert.equal(query.query, "SELECT $1, $2, $3, $4");
    assert.deepEqual(query.values, ["first", "second", 5, 6]);
  });

  it("uses MySQL ? marks in order with the Query Parameters", () => {
    const query = bindQuery(
      "SELECT ? , {{ $json.a }}, ? FROM t WHERE id IN ({{ $json.ids }})",
      ["p1", "p2"],
      (expression) => (expression.includes("ids") ? [7, 8] : "x"),
      "mysql",
    );
    assert.equal(query.query, "SELECT ? , ?, ? FROM t WHERE id IN (?, ?)");
    assert.deepEqual(query.values, ["p1", "x", "p2", 7, 8]);
  });

  it("gives NULL for an empty array and refuses an expression inside quotes", () => {
    assert.equal(bindQuery("SELECT {{ $json.a }}", [], () => [], "mysql").query, "SELECT NULL");
    assert.throws(
      () => bindQuery("SELECT '{{ $json.a }}'", [], () => "x", "postgres"),
      /cannot be inside quotes/,
    );
  });
});

describe("stringToArray blanks", () => {
  it("drops empty entries between commas", () => {
    assert.deepEqual(
      queryParameterValues("a, , b", () => undefined),
      ["a", "b"],
    );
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
      escape: String,
      escapeId: String,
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

describe("bindQuery lexing", () => {
  const value = () => "v";

  it("leaves comments alone and keeps MySQL values in place", () => {
    const bound = bindQuery(
      "-- why? {{ $json.a }}\n# it's ?\n/* ? */ SELECT ?, {{ $json.a }}",
      ["p"],
      value,
      "mysql",
    );
    assert.equal(bound.query, "-- why? {{ $json.a }}\n# it's ?\n/* ? */ SELECT ?, ?");
    assert.deepEqual(bound.values, ["p", "v"]);
    assert.equal(bound.placeholders?.length, 2);
  });

  it("reads backslash escapes in MySQL strings", () => {
    const bound = bindQuery("SELECT 'it\\'s ?', {{ $json.a }}", [], value, "mysql");
    assert.equal(bound.query, "SELECT 'it\\'s ?', ?");
    assert.throws(
      () => bindQuery("SELECT 'it\\'s {{ $json.a }}'", [], value, "mysql"),
      /inside quotes/,
    );
  });

  it("reads Postgres comments, dollar quotes, E strings and ? operators", () => {
    const text =
      "-- don't\n/* a /* b */ ' */ SELECT $$it's$$, E'x\\'y', 'a\\', data ?| array['k'], ";
    const bound = bindQuery(`${text}{{ $json.a }}`, [], value, "postgres");
    assert.equal(bound.query, `${text}$1`);
    for (const quoted of ["$$ {{ $json.a }} $$", "$f$ {{ $json.a }} $f$", "'{{ $json.a }}"]) {
      assert.throws(() => bindQuery(`SELECT ${quoted}`, [], value, "postgres"), /inside quotes/);
    }
  });

  it("uses the value as the SQL when the whole query is one expression", () => {
    const bound = bindQuery(" {{ $json.sql }} ", ["p"], () => "SELECT $1", "postgres");
    assert.deepEqual(bound, { query: "SELECT $1", values: ["p"] });
    assert.throws(() => bindQuery("{{ $json.sql }}", [], () => null, "mysql"), /SQL text/);
  });

  it("escapes MySQL values at their own places", async () => {
    const sent: unknown[] = [];
    const runner: MysqlRunner = {
      query: async (sql, values) => {
        sent.push(sql, values);
        return [[], undefined];
      },
      escape: (input) => `<${String(input)}>`,
      escapeId: (input) => `[${input}]`,
    };
    const query = bindQuery(
      `SELECT "it's ?", ?? FROM t WHERE a LIKE 'x?' AND b = {{ $json.a }}`,
      ["col"],
      value,
      "mysql",
    );
    await runMysqlQuery(runner, query);
    assert.deepEqual(sent, [`SELECT "it's ?", [col] FROM t WHERE a LIKE 'x?' AND b = <v>`, []]);
  });
});
