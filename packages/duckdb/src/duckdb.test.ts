// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bindQuery,
  buildQueries,
  normalizeValue,
  queryParameterValues,
  replaceEmptyStrings,
} from "./duckdb";
import { credentialTypes, nodes } from "./index";

const parse = (value: Record<string, unknown>) => {
  const node = nodes.find((entry) => entry.type === "duckdb.database");
  assert.ok(node);
  return node.config.parse(value) as Parameters<typeof buildQueries>[0];
};

describe("queryParameterValues", () => {
  it("splits plain text on commas", () => {
    assert.deepEqual(
      queryParameterValues("a, b, c", () => undefined),
      ["a", "b", "c"],
    );
  });

  it("evaluates expressions and keeps values with commas", () => {
    const values = queryParameterValues("={{ $json.a }},={{ $json.b }}", (expression) => {
      if (expression.includes("$json.a")) return "x,y";
      if (expression.includes("$json.b")) return 2;
      return undefined;
    });
    assert.deepEqual(values, ["x,y", 2]);
  });

  it("expands array expressions into values", () => {
    const values = queryParameterValues("={{ $json.ids }}", () => [1, "two", null]);
    assert.deepEqual(values, [1, "two", null]);
  });
});

describe("replaceEmptyStrings", () => {
  it("replaces empty strings with null at the top level", () => {
    assert.deepEqual(replaceEmptyStrings({ a: "", b: "x", c: 0 }), { a: null, b: "x", c: 0 });
  });
});

describe("normalizeValue", () => {
  it("makes values JSON-safe", () => {
    assert.equal(normalizeValue(1n), "1");
    assert.equal(normalizeValue(new Date("2024-01-02T03:04:05.000Z")), "2024-01-02T03:04:05.000Z");
    assert.equal(normalizeValue(Buffer.from("hi")), "aGk=");
    assert.equal(normalizeValue(new Uint8Array([104, 105])), "aGk=");
    assert.deepEqual(normalizeValue({ a: 1n, b: [Buffer.from("x")] }), { a: "1", b: ["eA=="] });
  });
});

describe("buildQueries", () => {
  it("builds one query per item with parameters", () => {
    const cfg = parse({
      operation: "executeQuery",
      query: "SELECT * FROM t WHERE id = ? AND name = ?",
      queryReplacement: "={{ $item.id }},={{ $item.name }}",
    });
    const queries = buildQueries(
      cfg,
      [
        { id: 1, name: "a" },
        { id: 2, name: "b" },
      ],
      {},
    );
    assert.equal(queries.length, 2);
    assert.equal(queries[0]?.query, "SELECT * FROM t WHERE id = ? AND name = ?");
    assert.deepEqual(queries[0]?.values, [1, "a"]);
    assert.deepEqual(queries[1]?.values, [2, "b"]);
  });

  it("asks for a query", () => {
    assert.throws(
      () => buildQueries(parse({ operation: "executeQuery" }), [{}], {}),
      /Write a query/,
    );
  });
});

describe("duckdb node and credential", () => {
  it("has its operation and defaults", () => {
    const node = nodes.find((entry) => entry.type === "duckdb.database");
    assert.ok(node);
    assert.equal(node.credentialTypes?.[0], "duckdb");
    assert.equal(node.actions?.length, 1);
    const parsed = node.config.parse({}) as { operation: string };
    assert.equal(parsed.operation, "executeQuery");
  });

  it("validates credential data", () => {
    const credential = credentialTypes[0];
    assert.ok(credential);
    assert.equal(credential.type, "duckdb");
    assert.deepEqual(credential.secretFields, []);
    assert.equal(credential.fields.safeParse({}).success, true);
    assert.equal(credential.fields.safeParse({ path: ":memory:" }).success, true);
  });

  it("creates an instance, connects, runs SELECT 1, and closes", async () => {
    const { DuckDBInstance } = await import("@duckdb/node-api");
    const instance = await DuckDBInstance.create(":memory:");
    const connection = await instance.connect();
    try {
      const result = await connection.runAndReadAll("SELECT 1 AS value");
      assert.deepEqual(result.getRowObjects(), [{ value: 1 }]);
    } finally {
      connection.disconnectSync();
      instance.closeSync();
    }
  });
});

describe("queryParameterValues blanks", () => {
  it("drops empty entries between commas before trimming", () => {
    assert.deepEqual(
      queryParameterValues("a, , b", () => undefined),
      ["a", "b"],
    );
  });
});

describe("bindQuery", () => {
  const scope: Record<string, unknown> = { name: "x' OR '1'='1" };
  const evaluate = (expression: string) => (expression.includes("name") ? scope.name : undefined);

  it("binds an expression in the query text instead of writing it into the SQL", () => {
    const bound = bindQuery("SELECT * FROM t WHERE name = {{ $json.name }}", [], evaluate);
    assert.equal(bound.query, "SELECT * FROM t WHERE name = ?");
    assert.deepEqual(bound.values, ["x' OR '1'='1"]);
  });

  it("keeps ? marks and expressions in order", () => {
    const bound = bindQuery("SELECT ? , {{ $json.name }}, ?", ["a", "b"], evaluate);
    assert.equal(bound.query, "SELECT ? , ?, ?");
    assert.deepEqual(bound.values, ["a", "x' OR '1'='1", "b"]);
  });

  it("gives one mark for each element of an array, and NULL for an empty array", () => {
    const bound = bindQuery("SELECT * FROM t WHERE id IN ({{ $json.ids }})", [], () => [1, 2]);
    assert.equal(bound.query, "SELECT * FROM t WHERE id IN (?, ?)");
    assert.deepEqual(bound.values, [1, 2]);
    const empty = bindQuery("SELECT {{ $json.ids }}", [], () => []);
    assert.equal(empty.query, "SELECT NULL");
    assert.deepEqual(empty.values, []);
  });

  it("refuses an expression inside quotes", () => {
    assert.throws(
      () => bindQuery("SELECT '{{ $json.name }}'", [], evaluate),
      /cannot be inside quotes/,
    );
  });

  it("leaves ? marks inside quotes alone", () => {
    const bound = bindQuery("SELECT '?' AS q, ? AS v", ["a"], evaluate);
    assert.equal(bound.query, "SELECT '?' AS q, ? AS v");
    assert.deepEqual(bound.values, ["a"]);
  });

  it("keeps extra parameters at the end so DuckDB reports the mismatch", () => {
    const bound = bindQuery("SELECT 1", ["a"], evaluate);
    assert.deepEqual(bound.values, ["a"]);
  });
});

describe("normalizeValue with DuckDB values", () => {
  it("turns DuckDB types into JSON-friendly values", async () => {
    const { DuckDBInstance } = await import("@duckdb/node-api");
    const instance = await DuckDBInstance.create(":memory:");
    const connection = await instance.connect();
    try {
      const result = await connection.runAndReadAll(
        "SELECT DATE '2024-01-02' AS d, TIMESTAMP '2024-01-02 03:04:05' AS t, CAST(1.5 AS DECIMAL(5,2)) AS dec, [1, 2] AS l, {'x': 1} AS s, '\\x01'::BLOB AS b, 7::UBIGINT AS big",
      );
      const row = normalizeValue(result.getRowObjects()[0]);
      assert.deepEqual(row, {
        d: "2024-01-02",
        t: "2024-01-02 03:04:05",
        dec: "1.50",
        l: [1, 2],
        s: { x: 1 },
        b: Buffer.from([1]).toString("base64"),
        big: "7",
      });
    } finally {
      connection.disconnectSync();
      instance.closeSync();
    }
  });
});

describe("bindQuery lexing", () => {
  const value = () => "v";

  it("does not count marks or expressions in comments and dollar quotes", () => {
    const text = "-- why? {{ $json.a }}\n/* a /* ? */ ' */ SELECT $$it's ?$$, E'x\\'?', ?, ";
    const bound = bindQuery(`${text}{{ $json.a }}`, ["p"], value);
    assert.equal(bound.query, `${text}?`);
    assert.deepEqual(bound.values, ["p", "v"]);
    assert.throws(() => bindQuery("SELECT $$ {{ $json.a }} $$", [], value), /inside quotes/);
  });

  it("numbers expressions after the parameters when the query uses $1", () => {
    const bound = bindQuery("SELECT {{ $json.a }}, $1", ["p"], value);
    assert.equal(bound.query, "SELECT $2, $1");
    assert.deepEqual(bound.values, ["p", "v"]);
  });

  it("uses the value as the SQL when the whole query is one expression", () => {
    const bound = bindQuery("{{ $json.sql }}", [], () => "SELECT 1");
    assert.deepEqual(bound, { query: "SELECT 1", values: [] });
    assert.throws(() => bindQuery("{{ $json.sql }}", [], () => undefined), /SQL text/);
  });
});
