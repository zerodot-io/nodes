// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callSimpleAnalytics, SimpleAnalyticsError, simpleAnalyticsAccess } from "./api";
import { simpleAnalyticsConfig } from "./config";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { apiKey: "sa_api_key_secret", userId: "sa_user_id_1" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: "simpleAnalytics.apiKey",
  data: { apiKey: "sa_api_key_secret", userId: "sa_user_id_1" },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; raw?: string; status?: number; headers?: Record<string, string> };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    return new Response(answer.raw ?? JSON.stringify(answer.body ?? {}), {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const headersOf = (call: Call | undefined) => call?.init.headers as Record<string, string>;

const run = async (config: Record<string, unknown>) => {
  const definition = def("simpleAnalytics.api");
  return await definition.run({
    config: definition.config.parse(config),
    input: null,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

afterEach(() => mock.restoreAll());

describe("simple analytics config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      simpleAnalyticsConfig.safeParse({ resource: "website", operation: "get" }).success,
      false,
    );
    assert.equal(
      simpleAnalyticsConfig.safeParse({ resource: "stats", operation: "get" }).success,
      true,
    );
  });

  it("has the node and the credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["simpleAnalytics.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["simpleAnalytics.apiKey"],
    );
  });
});

describe("simple analytics credential", () => {
  it("needs the right type and a key", () => {
    assert.throws(() => simpleAnalyticsAccess(null), /needs a Simple Analytics credential/);
    assert.throws(
      () => simpleAnalyticsAccess({ type: "simpleAnalytics.apiKey", data: { apiKey: " " } }),
      /no "apiKey"/,
    );
    assert.deepEqual(
      simpleAnalyticsAccess({
        type: "simpleAnalytics.apiKey",
        data: { apiKey: " k ", userId: " u " },
      }),
      { apiKey: "k", userId: "u" },
    );
  });

  it("tests with a read of the websites", async () => {
    const calls = mockFetch([{ body: { success: true, websites: [] } }]);
    const test = credentialTypes[0]?.test;
    assert.ok(test);
    await test(credential as never);
    assert.equal(calls[0]?.url, "https://simpleanalytics.com/api/websites");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0])["Api-Key"], "sa_api_key_secret");
    assert.equal(headersOf(calls[0])["User-Id"], "sa_user_id_1");
  });
});

describe("simple analytics call", () => {
  it("leaves out the empty query values and the User-Id of a stats call", async () => {
    const calls = mockFetch([{ body: { pageviews: 1 } }]);
    const answer = await callSimpleAnalytics(
      access,
      { method: "GET", path: "/example.com.json", query: { a: "1", b: "" } },
      options,
    );
    assert.deepEqual(answer, { pageviews: 1 });
    assert.equal(calls[0]?.url, "https://simpleanalytics.com/example.com.json?a=1");
    assert.equal(headersOf(calls[0])["User-Id"], undefined);
    assert.equal(calls[0]?.init.body, undefined);
  });

  it("builds an error from the answer, with hint and code, without the key", async () => {
    mockFetch([
      { status: 423, body: { ok: false, error: "Badge missing", code: "BADGE_REQUIRED" } },
    ]);
    await assert.rejects(
      callSimpleAnalytics(access, { method: "GET", path: "/example.com.json" }, options),
      (error: unknown) => {
        assert.ok(error instanceof SimpleAnalyticsError);
        assert.equal(error.status, 423);
        assert.equal(error.code, "BADGE_REQUIRED");
        assert.match(error.message, /Badge missing/);
        assert.match(error.message, /locked/);
        assert.doesNotMatch(error.message, /sa_api_key_secret/);
        return true;
      },
    );
  });

  it("reads Retry-After on a rate limit", async () => {
    mockFetch([{ status: 429, body: {}, headers: { "retry-after": "12" } }]);
    await assert.rejects(
      callSimpleAnalytics(access, { method: "GET", path: "/example.com.json" }, options),
      (error: unknown) => {
        assert.ok(error instanceof SimpleAnalyticsError);
        assert.equal(error.retryAfter, 12);
        assert.match(error.message, /12 seconds/);
        return true;
      },
    );
  });

  it("fails on ok false with a 200 status", async () => {
    mockFetch([{ body: { ok: false, error: "Nope" } }]);
    await assert.rejects(
      callSimpleAnalytics(access, { method: "GET", path: "/x.json" }, options),
      /Nope/,
    );
  });
});

describe("simple analytics requests", () => {
  const build = (config: Record<string, unknown>) =>
    buildRequest(simpleAnalyticsConfig.parse(config));

  it("stats.get", () => {
    const { call } = build({
      resource: "stats",
      operation: "get",
      hostname: "example.com",
      fields: "pages,seconds_on_page",
      start: "today-7d",
      end: "yesterday",
      timezone: "Europe/Amsterdam",
      interval: "week",
      statsLimit: 10,
      info: false,
      filters: {
        pages: "/,/contact",
        country: "NL",
        device_type: "mobile",
        metadata: '{"app_id":"nl-123"}',
      },
    });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/example.com.json");
    assert.deepEqual(call.query, {
      version: 6,
      fields: "pages,seconds_on_page",
      events: undefined,
      start: "today-7d",
      end: "yesterday",
      timezone: "Europe/Amsterdam",
      interval: "week",
      info: false,
      limit: 10,
      page: undefined,
      pages: "/,/contact",
      country: "NL",
      referrer: undefined,
      utm_source: undefined,
      utm_medium: undefined,
      utm_campaign: undefined,
      utm_content: undefined,
      utm_term: undefined,
      browser_name: undefined,
      os_name: undefined,
      device_type: "mobile",
      "metadata.app_id": "nl-123",
    });
  });

  it("stats.get with a page path", async () => {
    const calls = mockFetch([{ body: { histogram: [] } }]);
    await run({
      resource: "stats",
      operation: "get",
      hostname: "example.com",
      path: "/product/a b",
      fields: "histogram",
    });
    assert.equal(
      calls[0]?.url,
      "https://simpleanalytics.com/example.com/product/a%20b.json?version=6&fields=histogram&info=true&limit=50",
    );
    assert.equal(headersOf(calls[0])["Api-Key"], "sa_api_key_secret");
  });

  it("stats.getEvents", async () => {
    const calls = mockFetch([{ body: { events: [{ name: "a", total: 1 }] } }]);
    const result = await run({
      resource: "stats",
      operation: "getEvents",
      hostname: "example.com",
      events: "a,b",
      start: "yesterday",
      end: "today",
      timezone: "Europe/Amsterdam",
    });
    assert.equal(
      calls[0]?.url,
      "https://simpleanalytics.com/example.com.json?version=6&events=a%2Cb&start=yesterday&end=today&timezone=Europe%2FAmsterdam&info=true&limit=50",
    );
    assert.deepEqual(result, { port: "out", data: { events: [{ name: "a", total: 1 }] } });
  });

  it("stats needs a hostname and valid metadata", () => {
    assert.throws(() => build({ resource: "stats", operation: "get" }), /needs "hostname"/);
    assert.throws(
      () =>
        build({
          resource: "stats",
          operation: "get",
          hostname: "a.com",
          filters: { metadata: "[1]" },
        }),
      /JSON object/,
    );
  });

  it("export.getDataPoints as json", async () => {
    const calls = mockFetch([{ body: { datapoints: [{ path: "/" }], meta: {} } }]);
    const result = await run({
      resource: "export",
      operation: "getDataPoints",
      hostname: "example.com",
      start: "2026-10-30",
      end: "2026-11-29",
      timezone: "Europe/Amsterdam",
      fields: "added_iso,path",
      exportType: "pageviews",
      format: "json",
      robots: true,
    });
    assert.equal(
      calls[0]?.url,
      "https://simpleanalytics.com/api/export/datapoints?version=6&hostname=example.com&start=2026-10-30&end=2026-11-29&timezone=Europe%2FAmsterdam&fields=added_iso%2Cpath&type=pageviews&format=json&robots=true",
    );
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0])["Api-Key"], "sa_api_key_secret");
    assert.equal(headersOf(calls[0])["User-Id"], "sa_user_id_1");
    assert.deepEqual(result, { port: "out", data: { datapoints: [{ path: "/" }], meta: {} } });
  });

  it("export.getDataPoints as ndjson and as csv", async () => {
    mockFetch([{ raw: '{"path":"/"}\n{"path":"/a"}\n' }, { raw: "path\n/\n" }]);
    const base = { resource: "export", operation: "getDataPoints", hostname: "example.com" };
    const lines = await run({ ...base, format: "ndjson" });
    assert.deepEqual(lines, { port: "out", data: [{ path: "/" }, { path: "/a" }] });
    const csv = await run({ ...base, format: "csv" });
    assert.deepEqual(csv, { port: "out", data: { text: "path\n/\n" } });
  });

  it("export needs a hostname", () => {
    assert.throws(
      () => build({ resource: "export", operation: "getDataPoints" }),
      /needs "hostname"/,
    );
  });

  it("website.getAll", async () => {
    const calls = mockFetch([{ body: { success: true, websites: [{ hostname: "a.com" }] } }]);
    const result = await run({ resource: "website", operation: "getAll" });
    assert.equal(calls[0]?.url, "https://simpleanalytics.com/api/websites");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0])["User-Id"], "sa_user_id_1");
    assert.deepEqual(result, { port: "out", data: [{ hostname: "a.com" }] });
  });

  it("website.add", async () => {
    const calls = mockFetch([{ body: { ok: true, hostname: "example.com" } }]);
    await run({
      resource: "website",
      operation: "add",
      hostname: "example.com",
      isPublic: true,
      timezone: "Europe/Amsterdam",
      label: "shop",
    });
    assert.equal(calls[0]?.url, "https://simpleanalytics.com/api/websites/add");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0])["Content-Type"], "application/json");
    assert.equal(headersOf(calls[0])["User-Id"], "sa_user_id_1");
    assert.deepEqual(JSON.parse(String(calls[0]?.init.body)), {
      hostname: "example.com",
      isPublic: true,
      timezone: "Europe/Amsterdam",
      label: "shop",
    });
  });
});
