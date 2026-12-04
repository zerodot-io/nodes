// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { IResult } from "mssql";
import { credentialTypes, nodes } from "./index";
import { buildQueries, mssqlConfig, normalizeMssqlError, rowsOf } from "./mssql";
import { queryParameterValues, replaceEmptyStrings } from "./sql-common";

const parse = (value: Record<string, unknown>) => {
  const node = nodes.find((entry) => entry.type === "mssql.database");
  assert.ok(node);
  return node.config.parse(value) as Parameters<typeof buildQueries>[0];
};

describe("mssqlConfig", () => {
  it("uses the usual defaults", () => {
    const config = mssqlConfig({ type: "mssql", data: { host: "db.x.io" } });
    assert.equal(config.server, "db.x.io");
    assert.equal(config.port, 1433);
    assert.equal(config.database, undefined);
    assert.equal(config.user, undefined);
    assert.equal(config.password, undefined);
    assert.deepEqual(config.options, { encrypt: true, trustServerCertificate: false });
    assert.equal(config.connectionTimeout, 30_000);
    assert.equal(config.requestTimeout, 30_000);
  });

  it("reads the login, encryption, and timeouts", () => {
    const config = mssqlConfig(
      {
        type: "mssql",
        data: {
          host: "h",
          port: "14330",
          database: "d",
          user: "u",
          password: "p",
          encrypt: "false",
          allowUnauthorizedCerts: "true",
        },
      },
      { connectTimeout: 5, requestTimeout: 7 },
    );
    assert.equal(config.server, "h");
    assert.equal(config.port, 14330);
    assert.equal(config.database, "d");
    assert.equal(config.user, "u");
    assert.equal(config.password, "p");
    assert.deepEqual(config.options, { encrypt: false, trustServerCertificate: true });
    assert.equal(config.connectionTimeout, 5000);
    assert.equal(config.requestTimeout, 7000);
  });

  it("fails without a credential or a host", () => {
    assert.throws(() => mssqlConfig(null), /Pick an MSSQL credential/);
    assert.throws(() => mssqlConfig({ type: "mssql", data: {} }), /no "host"/);
  });
});

describe("rowsOf", () => {
  it("flattens recordsets when rows exist", () => {
    const result = {
      recordsets: [[{ id: 1 }], [{ id: 2 }, { id: 3 }]],
      rowsAffected: [1, 2],
    } as unknown as IResult<unknown>;
    assert.deepEqual(rowsOf(result), [{ id: 1 }, { id: 2 }, { id: 3 }]);
  });

  it("returns rowsAffected when no rows exist", () => {
    const result = {
      recordsets: [[]],
      rowsAffected: [3],
    } as unknown as IResult<unknown>;
    assert.deepEqual(rowsOf(result), [{ rowsAffected: 3 }]);
  });

  it("returns success when there is no result data", () => {
    assert.deepEqual(rowsOf({ recordsets: [], rowsAffected: [] } as unknown as IResult<unknown>), [
      { success: true },
    ]);
  });
});

describe("normalizeMssqlError", () => {
  it("maps ECANCEL clearly", () => {
    const error = Object.assign(new Error("cancelled"), { code: "ECANCEL" });
    assert.match(normalizeMssqlError(error).message, /cancelled/i);
  });

  it("maps ETIMEOUT clearly", () => {
    const error = Object.assign(new Error("timed out"), { code: "ETIMEOUT" });
    assert.match(normalizeMssqlError(error).message, /timed out/i);
  });
});

describe("buildQueries", () => {
  it("builds one query per item with resolved templates", () => {
    const queries = buildQueries(
      parse({ operation: "executeQuery", query: "SELECT {{ $item.id }}" }),
      [{ id: 1 }, { id: 2 }],
      {},
    );
    assert.deepEqual(queries, [
      { query: "SELECT @p1", values: [1] },
      { query: "SELECT @p1", values: [2] },
    ]);
  });

  it("binds an expression in the query and refuses one inside quotes", () => {
    const build = (query: string) =>
      buildQueries(
        parse({ operation: "executeQuery", query, queryReplacement: "a" }),
        [{ name: "x' OR 1=1 --" }],
        {},
      );
    assert.deepEqual(build("SELECT @p1, {{ $item.name }} -- {{ $item.name }}"), [
      { query: "SELECT @p1, @p2 -- {{ $item.name }}", values: ["a", "x' OR 1=1 --"] },
    ]);
    assert.throws(() => build("SELECT '{{ $item.name }}'"), /inside quotes/);
    assert.throws(() => build("SELECT [{{ $item.name }}]"), /inside quotes/);
  });

  it("binds query parameters as @pN values", () => {
    const queries = buildQueries(
      parse({
        operation: "executeQuery",
        query: "SELECT * FROM t WHERE id = @p1 AND name = @p2",
        queryReplacement: "{{ $item.id }}, {{ $item.name }}",
      }),
      [{ id: 7, name: "a" }],
      {},
    );
    assert.equal(queries[0]?.query, "SELECT * FROM t WHERE id = @p1 AND name = @p2");
    assert.deepEqual(queries[0]?.values, [7, "a"]);
  });

  it("fails when query is missing", () => {
    assert.throws(
      () => buildQueries(parse({ operation: "executeQuery", query: "" }), [{}], {}),
      /Write a query/,
    );
  });

  it("includes item index on multi-item failures", () => {
    assert.throws(
      () =>
        buildQueries(
          parse({ operation: "executeQuery", query: "{{ $item.missing() }}" }),
          [{}, {}],
          {},
        ),
      /\(item 0\)/,
    );
  });
});

describe("sql helpers", () => {
  it("replaces empty strings at top level only", () => {
    assert.deepEqual(replaceEmptyStrings({ a: "", b: "x", c: 0 }), { a: null, b: "x", c: 0 });
  });

  it("splits query parameters without expressions", () => {
    assert.deepEqual(
      queryParameterValues("a, b, c", () => null),
      ["a", "b", "c"],
    );
  });
});

describe("registration", () => {
  it("registers the node and credential", () => {
    assert.ok(nodes.some((entry) => entry.type === "mssql.database"));
    assert.ok(credentialTypes.some((entry) => entry.type === "mssql"));
  });
});
