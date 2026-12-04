// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildQueries, normalizeValue, queryParameterValues, replaceEmptyStrings } from "./duckdb";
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
