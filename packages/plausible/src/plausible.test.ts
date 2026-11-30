// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callPlausible, callPlausibleList, plausibleAccess, plausibleErrorOf } from "./api";
import { plausibleConfig } from "./config";
import { plausibleCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { apiKey: "pl_secret-key", baseUrl: "https://plausible.io" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: "plausible.apiKey", data: { apiKey: "pl_secret-key" } };

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    return new Response(answer.status === 204 ? null : JSON.stringify(answer.body ?? {}), {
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
  const definition = def("plausible.api");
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

const build = (config: Record<string, unknown>) => buildRequest(plausibleConfig.parse(config));

afterEach(() => mock.restoreAll());

describe("plausible config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      plausibleConfig.safeParse({ resource: "team", operation: "delete" }).success,
      false,
    );
    assert.equal(
      plausibleConfig.safeParse({ resource: "goal", operation: "delete" }).success,
      true,
    );
  });

  it("has the node, the credential, and no trigger", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["plausible.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["plausible.apiKey"],
    );
  });
});

describe("plausible credential", () => {
  it("needs the right type and a key", () => {
    assert.throws(() => plausibleAccess(null), /needs a Plausible credential/);
    assert.throws(
      () => plausibleAccess({ type: "plausible.apiKey", data: { apiKey: " " } }),
      /no "apiKey"/,
    );
    assert.throws(
      () =>
        plausibleAccess({ type: "plausible.apiKey", data: { apiKey: "k", baseUrl: "ftp://x" } }),
      /must start with http/,
    );
  });

  it("uses the default and a self-hosted base URL", () => {
    assert.equal(plausibleAccess(credential).baseUrl, "https://plausible.io");
    assert.equal(
      plausibleAccess({
        type: "plausible.apiKey",
        data: { apiKey: "k", baseUrl: "https://stats.example.com/" },
      }).baseUrl,
      "https://stats.example.com",
    );
  });

  it("tests the key with a list of sites", async () => {
    const calls = mockFetch([{ body: { sites: [], meta: {} } }]);
    await plausibleCredential.test?.({
      type: "plausible.apiKey",
      data: { apiKey: "k", baseUrl: "https://stats.example.com" },
    } as never);
    assert.equal(urlOf(calls[0]).origin, "https://stats.example.com");
    assert.equal(urlOf(calls[0]).pathname, "/api/v1/sites");
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "1");
    assert.equal(headersOf(calls[0]).authorization, "Bearer k");
  });

  it("fails the test with the Plausible message", async () => {
    mockFetch([{ status: 401, body: { error: "Invalid API key" } }]);
    await assert.rejects(
      Promise.resolve(plausibleCredential.test?.(credential as never)),
      /Invalid API key.*did not accept the API key/,
    );
  });

  it("never shows the key in an error", () => {
    const error = plausibleErrorOf("GET /api/v1/sites", 403, { error: "No" });
    assert.doesNotMatch(error.message, /pl_secret/);
    assert.equal(error.status, 403);
  });
});

describe("plausible requests", () => {
  const query = (config: Record<string, unknown>) => {
    const { call } = build(config);
    return { call, url: new URL(`https://x${call.path}`), q: call.query ?? {} };
  };

  it("stats query", () => {
    const { call } = build({
      resource: "stats",
      operation: "query",
      siteId: "dummy.site",
      dateRange: "7d",
      metrics: ["visitors", "pageviews"],
      dimensions: "visit:country_name, time:day",
      filters: '[["is","visit:country_name",["Germany"]]]',
      orderBy: '[["visitors","desc"]]',
      includeImports: true,
      includeTimeLabels: true,
      includeTotalRows: true,
      paginationLimit: 10,
      paginationOffset: 20,
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/api/v2/query");
    assert.deepEqual(call.body, {
      site_id: "dummy.site",
      date_range: "7d",
      metrics: ["visitors", "pageviews"],
      dimensions: ["visit:country_name", "time:day"],
      filters: [["is", "visit:country_name", ["Germany"]]],
      order_by: [["visitors", "desc"]],
      include: { imports: true, time_labels: true, total_rows: true },
      pagination: { limit: 10, offset: 20 },
    });
  });

  it("stats query with a custom range and no extras", () => {
    const { call } = build({
      resource: "stats",
      operation: "query",
      siteId: "dummy.site",
      dateRange: "custom",
      dateRangeFrom: "2024-01-01",
      dateRangeTo: "2024-07-01",
    });
    assert.deepEqual(call.body, {
      site_id: "dummy.site",
      date_range: ["2024-01-01", "2024-07-01"],
      metrics: ["visitors"],
    });
  });

  it("stats realtime", () => {
    const { call } = build({ resource: "stats", operation: "realtime", siteId: "a.com" });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/api/v1/stats/realtime/visitors");
    assert.deepEqual(call.query, { site_id: "a.com" });
  });

  it("stats aggregate", () => {
    const { call } = build({
      resource: "stats",
      operation: "aggregate",
      siteId: "a.com",
      period: "6mo",
      metrics: ["visitors", "bounce_rate"],
      filters: "event:page==/blog/*",
      withImported: true,
      compare: "previous_period",
    });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/api/v1/stats/aggregate");
    assert.deepEqual(call.query, {
      site_id: "a.com",
      period: "6mo",
      date: undefined,
      property: undefined,
      metrics: "visitors,bounce_rate",
      filters: "event:page==/blog/*",
      with_imported: "true",
      compare: "previous_period",
      interval: undefined,
      limit: undefined,
      page: undefined,
    });
  });

  it("stats timeseries", () => {
    const { q, call } = query({
      resource: "stats",
      operation: "timeseries",
      siteId: "a.com",
      period: "custom",
      date: "2021-01-01,2021-01-31",
      interval: "month",
    });
    assert.equal(call.path, "/api/v1/stats/timeseries");
    assert.equal(q.interval, "month");
    assert.equal(q.date, "2021-01-01,2021-01-31");
    assert.equal(q.compare, undefined);
    assert.equal(q.limit, undefined);
  });

  it("stats breakdown", () => {
    const { q, call } = query({
      resource: "stats",
      operation: "breakdown",
      siteId: "a.com",
      property: "visit:source",
      limit: 5,
      page: 2,
    });
    assert.equal(call.path, "/api/v1/stats/breakdown");
    assert.equal(q.property, "visit:source");
    assert.equal(q.limit, 5);
    assert.equal(q.page, 2);
    assert.throws(
      () =>
        build({
          resource: "stats",
          operation: "breakdown",
          siteId: "a",
          property: "p",
          limit: 2000,
        }),
      /at most 1000/,
    );
    assert.throws(
      () => build({ resource: "stats", operation: "breakdown", siteId: "a" }),
      /needs "property"/,
    );
  });

  it("event send", () => {
    const { call } = build({
      resource: "event",
      operation: "send",
      domain: "dummy.site",
      eventName: "Purchase",
      url: "https://dummy.site/thanks",
      referrer: "https://x.com",
      props: '{"author":"John"}',
      revenueCurrency: "USD",
      revenueAmount: "1322.22",
      interactive: false,
      userAgent: "Mozilla/5.0",
      forwardedFor: "203.0.113.5",
      debugRequest: true,
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/api/event");
    assert.equal(call.auth, false);
    assert.deepEqual(call.headers, {
      "user-agent": "Mozilla/5.0",
      "x-forwarded-for": "203.0.113.5",
      "x-debug-request": "true",
    });
    assert.deepEqual(call.body, {
      name: "Purchase",
      url: "https://dummy.site/thanks",
      domain: "dummy.site",
      referrer: "https://x.com",
      props: { author: "John" },
      revenue: { currency: "USD", amount: "1322.22" },
      interactive: false,
    });
    assert.throws(
      () =>
        build({
          resource: "event",
          operation: "send",
          domain: "d",
          eventName: "pageview",
          url: "/",
          userAgent: "ua",
          revenueAmount: "1",
        }),
      /both/,
    );
  });

  it("event health", () => {
    const { call } = build({ resource: "event", operation: "health" });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/api/health");
    assert.equal(call.auth, false);
  });

  it("site operations", () => {
    const all = build({ resource: "site", operation: "getAll", teamId: "t1" });
    assert.equal(all.call.path, "/api/v1/sites");
    assert.deepEqual(all.call.query, { team_id: "t1" });
    assert.deepEqual(all.list, { itemsKey: "sites", mode: "cursor" });

    const get = build({ resource: "site", operation: "get", siteId: "a/b.com" });
    assert.equal(get.call.method, "GET");
    assert.equal(get.call.path, "/api/v1/sites/a%2Fb.com");

    const create = build({
      resource: "site",
      operation: "create",
      domain: "test-domain.com",
      timezone: "Europe/London",
      teamId: "t1",
      trackerScriptConfiguration: { file_downloads: true, installation_type: "manual" },
    });
    assert.equal(create.call.method, "POST");
    assert.equal(create.call.path, "/api/v1/sites");
    assert.deepEqual(create.call.body, {
      domain: "test-domain.com",
      timezone: "Europe/London",
      team_id: "t1",
      tracker_script_configuration: { file_downloads: true, installation_type: "manual" },
    });

    const update = build({
      resource: "site",
      operation: "update",
      siteId: "test-domain.com",
      domain: "new.com",
      trackerScriptConfiguration: { form_submissions: true },
    });
    assert.equal(update.call.method, "PUT");
    assert.equal(update.call.path, "/api/v1/sites/test-domain.com");
    assert.deepEqual(update.call.body, {
      domain: "new.com",
      tracker_script_configuration: { form_submissions: true },
    });

    const del = build({ resource: "site", operation: "delete", siteId: "test-domain.com" });
    assert.equal(del.call.method, "DELETE");
    assert.equal(del.call.path, "/api/v1/sites/test-domain.com");
    assert.throws(() => build({ resource: "site", operation: "create" }), /needs "domain"/);
  });

  it("team getAll", () => {
    const { call, list } = build({ resource: "team", operation: "getAll" });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/api/v1/sites/teams");
    assert.deepEqual(list, { itemsKey: "teams", mode: "cursor" });
  });

  it("shared link", () => {
    const { call } = build({
      resource: "sharedLink",
      operation: "findOrCreate",
      siteId: "a.com",
      name: "Wordpress",
    });
    assert.equal(call.method, "PUT");
    assert.equal(call.path, "/api/v1/sites/shared-links");
    assert.deepEqual(call.body, { site_id: "a.com", name: "Wordpress" });
  });

  it("goal operations", () => {
    const all = build({ resource: "goal", operation: "getAll", siteId: "a.com" });
    assert.equal(all.call.path, "/api/v1/sites/goals");
    assert.deepEqual(all.call.query, { site_id: "a.com" });
    assert.deepEqual(all.list, { itemsKey: "goals", mode: "cursor" });

    const event = build({
      resource: "goal",
      operation: "findOrCreate",
      siteId: "a.com",
      goalType: "event",
      eventName: "Signup",
      displayName: "Sign up",
      customProps: '{"country":"Estonia"}',
    });
    assert.equal(event.call.method, "PUT");
    assert.equal(event.call.path, "/api/v1/sites/goals");
    assert.deepEqual(event.call.body, {
      site_id: "a.com",
      goal_type: "event",
      event_name: "Signup",
      display_name: "Sign up",
      custom_props: { country: "Estonia" },
    });

    const page = build({
      resource: "goal",
      operation: "findOrCreate",
      siteId: "a.com",
      goalType: "page",
      pagePath: "/register",
    });
    assert.deepEqual(page.call.body, {
      site_id: "a.com",
      goal_type: "page",
      page_path: "/register",
    });

    const del = build({ resource: "goal", operation: "delete", siteId: "a.com", goalId: "1" });
    assert.equal(del.call.method, "DELETE");
    assert.equal(del.call.path, "/api/v1/sites/goals/1");
    assert.deepEqual(del.call.body, { site_id: "a.com" });
  });

  it("custom property operations", () => {
    const all = build({ resource: "customProperty", operation: "getAll", siteId: "a.com" });
    assert.equal(all.call.path, "/api/v1/sites/custom-props");
    assert.deepEqual(all.call.query, { site_id: "a.com" });
    assert.deepEqual(all.list, { itemsKey: "custom_properties", mode: "all" });

    const create = build({
      resource: "customProperty",
      operation: "create",
      siteId: "a.com",
      property: "title",
    });
    assert.equal(create.call.method, "PUT");
    assert.equal(create.call.path, "/api/v1/sites/custom-props");
    assert.deepEqual(create.call.body, { site_id: "a.com", property: "title" });

    const del = build({
      resource: "customProperty",
      operation: "delete",
      siteId: "a.com",
      property: "title",
    });
    assert.equal(del.call.method, "DELETE");
    assert.equal(del.call.path, "/api/v1/sites/custom-props/title");
    assert.deepEqual(del.call.body, { site_id: "a.com" });
  });

  it("guest operations", () => {
    const all = build({ resource: "guest", operation: "getAll", siteId: "a.com" });
    assert.equal(all.call.path, "/api/v1/sites/guests");
    assert.deepEqual(all.call.query, { site_id: "a.com" });
    assert.deepEqual(all.list, { itemsKey: "guests", mode: "cursor" });

    const invite = build({
      resource: "guest",
      operation: "invite",
      siteId: "a.com",
      email: "alice@example.com",
      role: "editor",
    });
    assert.equal(invite.call.method, "PUT");
    assert.equal(invite.call.path, "/api/v1/sites/guests");
    assert.deepEqual(invite.call.body, {
      site_id: "a.com",
      email: "alice@example.com",
      role: "editor",
    });

    const del = build({
      resource: "guest",
      operation: "delete",
      siteId: "a.com",
      email: "alice@example.com",
    });
    assert.equal(del.call.method, "DELETE");
    assert.equal(del.call.path, "/api/v1/sites/guests/alice%40example.com");
    assert.deepEqual(del.call.body, { site_id: "a.com" });
  });

  it("fails for bad JSON and missing fields", () => {
    assert.throws(
      () => build({ resource: "stats", operation: "query", siteId: "a.com", filters: "not json" }),
      /"filters" must be JSON/,
    );
    assert.throws(
      () => build({ resource: "stats", operation: "query", siteId: "a.com", orderBy: "{}" }),
      /must be a JSON array/,
    );
    assert.throws(() => build({ resource: "site", operation: "get" }), /needs "siteId"/);
  });
});

describe("plausible network calls", () => {
  it("sends the key, the JSON body, and the self-hosted address", async () => {
    const calls = mockFetch([{ body: { results: [] } }]);
    await callPlausible(
      { apiKey: "k", baseUrl: "https://stats.example.com" },
      { method: "POST", path: "/api/v2/query", body: { site_id: "a.com" } },
      options,
    );
    assert.equal(calls[0]?.url, "https://stats.example.com/api/v2/query");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer k");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { site_id: "a.com" });
  });

  it("leaves out the key when auth is off", async () => {
    const calls = mockFetch([{ status: 202, body: {} }]);
    await callPlausible(
      access,
      {
        method: "POST",
        path: "/api/event",
        auth: false,
        headers: { "user-agent": "ua" },
        body: {},
      },
      options,
    );
    assert.equal(headersOf(calls[0]).authorization, undefined);
    assert.equal(headersOf(calls[0])["user-agent"], "ua");
  });

  it("wraps a number answer", async () => {
    mockFetch([{ body: 21 }]);
    const result = await run({ resource: "stats", operation: "realtime", siteId: "a.com" });
    assert.deepEqual(result, { port: "out", data: { value: 21 } });
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "site", operation: "delete", siteId: "a.com" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("returns a limit of items from the first page", async () => {
    const calls = mockFetch([
      {
        body: { sites: [{ domain: "a" }, { domain: "b" }, { domain: "c" }], meta: { after: "x" } },
      },
    ]);
    const result = await run({ resource: "site", operation: "getAll", limit: 2 });
    assert.deepEqual(result, { port: "out", data: [{ domain: "a" }, { domain: "b" }] });
    assert.equal(calls.length, 1);
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "2");
  });

  it("returns all items with the same limit on every page", async () => {
    const calls = mockFetch([
      { body: { goals: [{ id: "1" }], meta: { after: "c1", before: null, limit: 100 } } },
      { body: { goals: [{ id: "2" }], meta: { after: null, before: "c1", limit: 100 } } },
    ]);
    const result = await run({
      resource: "goal",
      operation: "getAll",
      siteId: "a.com",
      returnAll: true,
    });
    assert.deepEqual(result, { port: "out", data: [{ id: "1" }, { id: "2" }] });
    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[0]).searchParams.get("after"), null);
    assert.equal(urlOf(calls[1]).searchParams.get("after"), "c1");
    assert.equal(urlOf(calls[0]).searchParams.get("site_id"), "a.com");
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "100");
    assert.equal(urlOf(calls[1]).searchParams.get("limit"), "100");
  });

  it("reads a list without pages", async () => {
    const calls = mockFetch([{ body: { custom_properties: [{ property: "author" }] } }]);
    const items = await callPlausibleList(
      access,
      { method: "GET", path: "/api/v1/sites/custom-props", query: { site_id: "a.com" } },
      { itemsKey: "custom_properties", mode: "all" },
      null,
      options,
    );
    assert.deepEqual(items, [{ property: "author" }]);
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), null);
  });

  it("fails with the Plausible message", async () => {
    mockFetch([{ status: 404, body: { error: "Site not found" } }]);
    await assert.rejects(
      run({ resource: "site", operation: "get", siteId: "a.com" }),
      /Site not found.*did not find the resource/,
    );
  });

  it("fails without a credential of the right type", async () => {
    await assert.rejects(
      run({ resource: "team", operation: "getAll" }, null),
      /needs a Plausible credential/,
    );
  });
});
