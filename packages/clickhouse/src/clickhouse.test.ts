// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  CLICKHOUSE_CREDENTIAL,
  callClickHouse,
  clickhouseAccess,
  clickhouseErrorOf,
} from "./api";
import { clickhouseConfig } from "./config";
import { clickhouseCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = {
  baseUrl: "http://localhost:8123",
  username: "default",
  password: "ch-secret",
};
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: CLICKHOUSE_CREDENTIAL,
  data: { baseUrl: "http://localhost:8123/", username: "default", password: "ch-secret" },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; text?: string };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const body =
      answer.text ?? (answer.status === 204 ? "" : JSON.stringify(answer.body ?? {}));
    return new Response(answer.status === 204 ? null : body, {
      status: answer.status ?? 200,
    });
  });
  return calls;
}

const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("clickhouse.api");
  return await definition.run({
    config: definition.config.parse(config),
    input: null,
    credential: cred,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

afterEach(() => mock.restoreAll());

describe("clickhouse config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      clickhouseConfig.safeParse({ resource: "database", operation: "execute" }).success,
      false,
    );
    assert.equal(
      clickhouseConfig.safeParse({ resource: "query", operation: "execute", query: "SELECT 1" })
        .success,
      true,
    );
  });

  it("requires a query for query.execute", () => {
    assert.equal(
      clickhouseConfig.safeParse({ resource: "query", operation: "execute" }).success,
      false,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["clickhouse.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["clickhouse.http"],
    );
  });
});

describe("clickhouse credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => clickhouseAccess(null), /needs a ClickHouse HTTP credential/);
    assert.throws(
      () =>
        clickhouseAccess({
          type: CLICKHOUSE_CREDENTIAL,
          data: { baseUrl: " ", username: "default", password: "" },
        }),
      /no "baseUrl"/,
    );
    assert.throws(
      () =>
        clickhouseAccess({
          type: CLICKHOUSE_CREDENTIAL,
          data: { baseUrl: "http://localhost:8123", username: " ", password: "" },
        }),
      /no "username"/,
    );
  });

  it("normalizes the base URL and allows an empty password", () => {
    const result = clickhouseAccess({
      type: CLICKHOUSE_CREDENTIAL,
      data: { baseUrl: "http://localhost:8123/", username: "default", password: "" },
    });
    assert.deepEqual(result, {
      baseUrl: "http://localhost:8123",
      username: "default",
      password: "",
    });
  });

  it("tests the credential with SELECT 1", async () => {
    const calls = mockFetch([{ body: { data: [{ "1": 1 }] } }]);
    await clickhouseCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).origin + urlOf(calls[0]).pathname, "http://localhost:8123/");
    assert.equal(urlOf(calls[0]).searchParams.get("default_format"), "JSON");
    assert.equal(calls[0]?.init.body, "SELECT 1");
    assert.equal(headersOf(calls[0])["x-clickhouse-user"], "default");
    assert.equal(headersOf(calls[0])["x-clickhouse-key"], "ch-secret");
  });

  it("fails the test with the ClickHouse message", async () => {
    mockFetch([{ status: 401, text: "Authentication failed: password is incorrect" }]);
    await assert.rejects(
      Promise.resolve(clickhouseCredential.test?.(credential as never)),
      /Authentication failed.*did not accept the credentials/,
    );
  });
});

describe("clickhouse requests", () => {
  it("builds an execute query request", () => {
    const request = buildRequest(
      clickhouseConfig.parse({
        resource: "query",
        operation: "execute",
        query: "SELECT count() FROM events",
        database: "analytics",
      }),
    );
    assert.deepEqual(request, {
      query: "SELECT count() FROM events",
      database: "analytics",
    });
  });

  it("builds list databases request", () => {
    const request = buildRequest(
      clickhouseConfig.parse({ resource: "database", operation: "list" }),
    );
    assert.deepEqual(request, { query: "SHOW DATABASES" });
  });

  it("builds list tables request", () => {
    assert.deepEqual(
      buildRequest(clickhouseConfig.parse({ resource: "table", operation: "list" })),
      { query: "SHOW TABLES" },
    );
    assert.deepEqual(
      buildRequest(
        clickhouseConfig.parse({ resource: "table", operation: "list", database: "analytics" }),
      ),
      { query: "SHOW TABLES FROM `analytics`", database: "analytics" },
    );
  });

  it("quotes database identifiers for table list", () => {
    const request = buildRequest(
      clickhouseConfig.parse({
        resource: "table",
        operation: "list",
        database: "my`db",
      }),
    );
    assert.equal(request.query, "SHOW TABLES FROM `my\\`db`");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(clickhouseConfig.parse({ resource: "query", operation: "execute" })),
      /needs a query|query/i,
    );
  });
});

describe("clickhouse network calls", () => {
  it("sends auth headers and query body", async () => {
    const calls = mockFetch([{ body: { data: [{ value: 1 }], rows: 1 } }]);
    const result = await run({
      resource: "query",
      operation: "execute",
      query: "SELECT 1 AS value",
    });

    assert.equal(urlOf(calls[0]).origin + urlOf(calls[0]).pathname, "http://localhost:8123/");
    assert.equal(urlOf(calls[0]).searchParams.get("default_format"), "JSON");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0])["x-clickhouse-user"], "default");
    assert.equal(headersOf(calls[0])["x-clickhouse-key"], "ch-secret");
    assert.equal(headersOf(calls[0])["content-type"], "text/plain; charset=utf-8");
    assert.equal(calls[0]?.init.body, "SELECT 1 AS value");
    assert.deepEqual(result, { port: "out", data: { data: [{ value: 1 }], rows: 1 } });
  });

  it("passes the database parameter", async () => {
    const calls = mockFetch([{ body: { data: [] } }]);
    await run({
      resource: "query",
      operation: "execute",
      query: "SELECT 1",
      database: "analytics",
    });
    assert.equal(urlOf(calls[0]).searchParams.get("database"), "analytics");
  });

  it("runs list databases and list tables", async () => {
    const calls = mockFetch([
      { body: { data: [{ name: "default" }, { name: "system" }] } },
      { body: { data: [{ name: "events" }] } },
    ]);

    assert.deepEqual(await run({ resource: "database", operation: "list" }), {
      port: "out",
      data: { data: [{ name: "default" }, { name: "system" }] },
    });
    assert.deepEqual(
      await run({ resource: "table", operation: "list", database: "analytics" }),
      { port: "out", data: { data: [{ name: "events" }] } },
    );

    assert.equal(calls[0]?.init.body, "SHOW DATABASES");
    assert.equal(calls[1]?.init.body, "SHOW TABLES FROM `analytics`");
    assert.equal(urlOf(calls[1]).searchParams.get("database"), "analytics");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ text: "" }]);
    const result = await run({
      resource: "query",
      operation: "execute",
      query: "CREATE TABLE IF NOT EXISTS t (id UInt8) ENGINE = Memory",
    });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("returns text when the answer is not JSON", async () => {
    mockFetch([{ text: "Ok." }]);
    const result = await run({ resource: "query", operation: "execute", query: "SELECT 1" });
    assert.deepEqual(result, { port: "out", data: { value: "Ok." } });
  });

  it("maps ClickHouse errors and status hints", async () => {
    mockFetch([{ status: 401, text: "Authentication failed" }]);
    await assert.rejects(
      run({ resource: "query", operation: "execute", query: "SELECT 1" }),
      /Authentication failed.*did not accept the credentials/,
    );

    mockFetch([{ status: 403, text: "Not enough privileges" }]);
    await assert.rejects(
      run({ resource: "database", operation: "list" }),
      /Not enough privileges.*may lack access/,
    );

    mockFetch([{ status: 404, text: "Not found" }]);
    await assert.rejects(
      run({ resource: "query", operation: "execute", query: "SELECT 1" }),
      /Not found.*Check the base URL/,
    );
  });

  it("never leaks the password in errors", async () => {
    mockFetch([{ status: 401, text: "Authentication failed" }]);
    await assert.rejects(
      callClickHouse(access, { query: "SELECT 1" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /ch-secret/);
        assert.match(message, /did not accept the credentials/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "query", operation: "execute", query: "SELECT 1" }, null),
      /needs a ClickHouse HTTP credential/,
    );
  });
});

describe("clickhouse error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = clickhouseErrorOf("query", 403, "Not enough privileges");
    assert.match(error.message, /Not enough privileges/);
    assert.doesNotMatch(error.message, /ch-secret/);
    assert.equal(error.status, 403);
  });
});
