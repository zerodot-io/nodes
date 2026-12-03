// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { SIGNOZ_CREDENTIAL, callSigNoz, signozAccess, signozErrorOf } from "./api";
import { signozConfig } from "./config";
import { signozCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "https://signoz.example.com", apiKey: "sig-secret-key" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: SIGNOZ_CREDENTIAL,
  data: { baseUrl: "https://signoz.example.com", apiKey: "sig-secret-key" },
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
    const body = answer.text ?? (answer.status === 204 ? "" : JSON.stringify(answer.body ?? {}));
    return new Response(answer.status === 204 ? null : body, {
      status: answer.status ?? 200,
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("signoz.api");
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

describe("signoz config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(signozConfig.safeParse({ resource: "dashboard", operation: "run" }).success, false);
    assert.equal(
      signozConfig.safeParse({ resource: "query", operation: "run" }).success,
      false,
    );
    assert.equal(
      signozConfig.safeParse({
        resource: "query",
        operation: "run",
        startMs: 1,
        endMs: 2,
        requestType: "scalar",
        compositeQuery: { queries: [] },
      }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["signoz.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["signoz.apiKey"],
    );
  });
});

describe("signoz credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => signozAccess(null), /needs a SigNoz API key credential/);
    assert.throws(
      () => signozAccess({ type: SIGNOZ_CREDENTIAL, data: { baseUrl: " ", apiKey: "k" } }),
      /no "baseUrl"/,
    );
    assert.throws(
      () =>
        signozAccess({
          type: SIGNOZ_CREDENTIAL,
          data: { baseUrl: "https://signoz.example.com", apiKey: " " },
        }),
      /no "apiKey"/,
    );
  });

  it("tests the key with the dashboards endpoint", async () => {
    const calls = mockFetch([{ body: { status: "success", data: [] } }]);
    await signozCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/v2/dashboards");
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "1");
    assert.equal(headersOf(calls[0])["SIGNOZ-API-KEY"], "sig-secret-key");
  });

  it("fails the test with the SigNoz message", async () => {
    mockFetch([{ status: 401, body: { error: { message: "invalid api key" } } }]);
    await assert.rejects(
      Promise.resolve(signozCredential.test?.(credential as never)),
      /invalid api key.*did not accept the API key/,
    );
  });
});

describe("signoz requests", () => {
  it("lists dashboards", () => {
    const request = buildRequest(
      signozConfig.parse({
        resource: "dashboard",
        operation: "list",
        query: "name contains prod",
        limit: 20,
        offset: 0,
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/v2/dashboards",
      query: { query: "name contains prod", limit: 20, offset: 0 },
    });
  });

  it("gets a dashboard", () => {
    const request = buildRequest(
      signozConfig.parse({ resource: "dashboard", operation: "get", dashboardId: "dash-1" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/v2/dashboards/dash-1" });
  });

  it("lists alert rules", () => {
    const request = buildRequest(
      signozConfig.parse({ resource: "alertRule", operation: "list", limit: 10 }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/v3/rules",
      query: { limit: 10 },
    });
  });

  it("gets an alert rule", () => {
    const request = buildRequest(
      signozConfig.parse({ resource: "alertRule", operation: "get", alertRuleId: "rule-1" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/v2/rules/rule-1" });
  });

  it("runs a query", () => {
    const compositeQuery = {
      queries: [
        {
          type: "builder_query",
          spec: { name: "A", signal: "metrics", aggregations: [{ metricName: "up" }] },
        },
      ],
    };
    const request = buildRequest(
      signozConfig.parse({
        resource: "query",
        operation: "run",
        startMs: 1000,
        endMs: 2000,
        requestType: "time_series",
        schemaVersion: "v1",
        compositeQuery,
        variables: { service: "api" },
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/v5/query_range",
      body: {
        start: 1000,
        end: 2000,
        requestType: "time_series",
        compositeQuery,
        schemaVersion: "v1",
        variables: { service: "api" },
      },
    });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      signozConfig.parse({ resource: "dashboard", operation: "get", dashboardId: "a/b" }),
    );
    assert.equal(request.path, "/api/v2/dashboards/a%2Fb");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(signozConfig.parse({ resource: "dashboard", operation: "get" })),
      /needs "dashboardId"/,
    );
    assert.throws(
      () => buildRequest(signozConfig.parse({ resource: "alertRule", operation: "get" })),
      /needs "alertRuleId"/,
    );
    assert.throws(
      () =>
        buildRequest(
          signozConfig.parse({
            resource: "query",
            operation: "run",
            startMs: 1,
            endMs: 2,
            requestType: "scalar",
          } as never),
        ),
      /needs "compositeQuery"|compositeQuery/,
    );
  });
});

describe("signoz network calls", () => {
  it("sends auth header and returns dashboard data", async () => {
    const calls = mockFetch([{ body: { status: "success", data: [{ id: "d1" }] } }]);
    const result = await run({ resource: "dashboard", operation: "list", limit: 5 });

    assert.equal(calls[0]?.url, "https://signoz.example.com/api/v2/dashboards?limit=5");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0])["SIGNOZ-API-KEY"], "sig-secret-key");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(result, { port: "out", data: { status: "success", data: [{ id: "d1" }] } });
  });

  it("runs dashboard get and alert rule operations", async () => {
    const calls = mockFetch([
      { body: { status: "success", data: { id: "d1" } } },
      { body: { status: "success", data: [{ id: "r1" }] } },
      { body: { status: "success", data: { id: "r1" } } },
    ]);

    assert.deepEqual(await run({ resource: "dashboard", operation: "get", dashboardId: "d1" }), {
      port: "out",
      data: { status: "success", data: { id: "d1" } },
    });
    assert.deepEqual(await run({ resource: "alertRule", operation: "list", limit: 10 }), {
      port: "out",
      data: { status: "success", data: [{ id: "r1" }] },
    });
    assert.deepEqual(await run({ resource: "alertRule", operation: "get", alertRuleId: "r1" }), {
      port: "out",
      data: { status: "success", data: { id: "r1" } },
    });

    assert.equal(urlOf(calls[0]).pathname, "/api/v2/dashboards/d1");
    assert.equal(urlOf(calls[1]).pathname, "/api/v3/rules");
    assert.equal(urlOf(calls[1]).searchParams.get("limit"), "10");
    assert.equal(urlOf(calls[2]).pathname, "/api/v2/rules/r1");
  });

  it("runs query_range", async () => {
    const compositeQuery = {
      queries: [
        {
          type: "builder_query",
          spec: {
            name: "A",
            signal: "logs",
            filter: { expression: "severity_text = 'ERROR'" },
            limit: 10,
          },
        },
      ],
    };
    const calls = mockFetch([{ body: { status: "success", data: { result: [] } } }]);
    const result = await run({
      resource: "query",
      operation: "run",
      startMs: 1000,
      endMs: 2000,
      requestType: "raw",
      schemaVersion: "v1",
      compositeQuery,
    });

    assert.equal(urlOf(calls[0]).pathname, "/api/v5/query_range");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), {
      start: 1000,
      end: 2000,
      requestType: "raw",
      compositeQuery,
      schemaVersion: "v1",
    });
    assert.deepEqual(result, { port: "out", data: { status: "success", data: { result: [] } } });
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "dashboard", operation: "get", dashboardId: "d1" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps SigNoz error shapes and status hints", async () => {
    mockFetch([{ status: 401, body: { error: { message: "invalid key" } } }]);
    await assert.rejects(
      run({ resource: "dashboard", operation: "list" }),
      /invalid key.*did not accept the API key/,
    );

    mockFetch([{ status: 403, body: { message: "forbidden" } }]);
    await assert.rejects(
      run({ resource: "dashboard", operation: "list" }),
      /forbidden.*may lack the required permission/,
    );

    mockFetch([{ status: 429, body: { message: "too many requests" } }]);
    await assert.rejects(
      run({ resource: "dashboard", operation: "list" }),
      /rate limit reached/i,
    );
  });

  it("never leaks the API key in errors", async () => {
    mockFetch([{ status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(
      callSigNoz(access, { method: "GET", path: "/api/v2/dashboards" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /sig-secret-key/);
        assert.match(message, /did not accept the API key/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "dashboard", operation: "list" }, null),
      /needs a SigNoz API key credential/,
    );
  });
});

describe("signoz error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = signozErrorOf("GET /api/v2/dashboards", 403, { message: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /sig-secret-key/);
    assert.equal(error.status, 403);
  });
});
