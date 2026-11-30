// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callPosthog, callPosthogList, PosthogError, posthogAccess, posthogErrorOf } from "./api";
import { OPERATIONS_OF, posthogConfig } from "./config";
import { credentialTypes, nodes } from "./index";
import { buildRequest, listOf } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: "posthog.apiKey",
  data: { region: "us", personalApiKey: "phx_secret", projectId: "42", projectApiKey: "phc_pub" },
};
const access = posthogAccess(credential);

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; headers?: Record<string, string> };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    return new Response(answer.status === 204 ? null : JSON.stringify(answer.body ?? {}), {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("posthog.api");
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

const APP = "https://us.posthog.com/api/projects/42";
const INGEST = "https://us.i.posthog.com";

describe("posthog config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      posthogConfig.safeParse({ resource: "cohort", operation: "capture" }).success,
      false,
    );
    assert.equal(
      posthogConfig.safeParse({ resource: "event", operation: "capture" }).success,
      true,
    );
  });

  it("has the node, the credential, and no trigger", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["posthog.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["posthog.apiKey"],
    );
  });
});

describe("posthog credential", () => {
  it("needs the right type and the keys", () => {
    assert.throws(() => posthogAccess(null), /needs a PostHog credential/);
    assert.throws(() => posthogAccess({ type: "x", data: {} }), /needs a PostHog credential/);
    assert.throws(
      () => posthogAccess({ type: "posthog.apiKey", data: { projectId: "1" } }),
      /no "personalApiKey"/,
    );
    assert.throws(
      () => posthogAccess({ type: "posthog.apiKey", data: { personalApiKey: "k" } }),
      /no "projectId"/,
    );
  });

  it("picks the hosts of a region", () => {
    const eu = posthogAccess({
      type: "posthog.apiKey",
      data: { region: "eu", personalApiKey: " k ", projectId: "7" },
    });
    assert.equal(eu.app, "https://eu.posthog.com");
    assert.equal(eu.ingest, "https://eu.i.posthog.com");
    assert.equal(eu.personalApiKey, "k");
    assert.equal(eu.projectApiKey, undefined);
  });

  it("uses one custom host for both APIs", () => {
    const own = posthogAccess({
      type: "posthog.apiKey",
      data: {
        region: "custom",
        host: "https://ph.example.com/",
        personalApiKey: "k",
        projectId: "7",
      },
    });
    assert.equal(own.app, "https://ph.example.com");
    assert.equal(own.ingest, "https://ph.example.com");
    assert.throws(
      () =>
        posthogAccess({
          type: "posthog.apiKey",
          data: { region: "custom", personalApiKey: "k", projectId: "7" },
        }),
      /no "host"/,
    );
    assert.throws(
      () =>
        posthogAccess({
          type: "posthog.apiKey",
          data: { region: "custom", host: "ftp://x", personalApiKey: "k", projectId: "7" },
        }),
      /must start with/,
    );
  });

  it("tests with a read of the project", async () => {
    const calls = mockFetch([{ body: { id: 42 } }]);
    const test = credentialTypes[0]?.test;
    assert.ok(test);
    await test(credential as never);
    assert.equal(calls[0]?.url, `${APP}/`);
    assert.equal(calls[0]?.init.method, "GET");
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, "Bearer phx_secret");
  });
});

describe("posthog call", () => {
  it("sends the key, a JSON body, and the query", async () => {
    const calls = mockFetch([{ body: { id: 1 } }]);
    const answer = await callPosthog(
      access,
      {
        method: "POST",
        api: "app",
        path: "/api/projects/42/x/",
        query: { a: 1, b: "" },
        body: { n: 1 },
      },
      options,
    );
    assert.deepEqual(answer, { id: 1 });
    assert.equal(calls[0]?.url, "https://us.posthog.com/api/projects/42/x/?a=1");
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, "Bearer phx_secret");
    assert.equal(headers["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { n: 1 });
  });

  it("sends no key to a public endpoint", async () => {
    const calls = mockFetch([{}]);
    await callPosthog(
      access,
      { method: "POST", api: "ingest", path: "/batch/", body: {} },
      options,
    );
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, undefined);
    assert.equal(calls[0]?.url, `${INGEST}/batch/`);
  });

  it("sends no body for a GET and a DELETE", async () => {
    const calls = mockFetch([{}, {}]);
    await callPosthog(access, { method: "GET", api: "app", path: "/x" }, options);
    await callPosthog(access, { method: "DELETE", api: "app", path: "/x" }, options);
    assert.equal(calls[0]?.init.body, undefined);
    assert.equal(calls[1]?.init.body, undefined);
  });

  it("builds an error from the error shape, with a hint, without the key", async () => {
    mockFetch([
      {
        status: 400,
        body: { type: "validation_error", code: "invalid_input", detail: "bad key", attr: "key" },
      },
    ]);
    await assert.rejects(
      callPosthog(access, { method: "POST", api: "app", path: "/x", body: {} }, options),
      (error: unknown) => {
        assert.ok(error instanceof PosthogError);
        assert.equal(error.status, 400);
        assert.equal(error.code, "invalid_input");
        assert.match(error.message, /key: bad key/);
        assert.doesNotMatch(error.message, /phx_secret/);
        return true;
      },
    );
  });

  it("adds a hint for known statuses", () => {
    const error = posthogErrorOf("GET /x", 404, { detail: "Not found." });
    assert.match(error.message, /did not find the resource/);
  });

  it("reads Retry-After on a rate limit", async () => {
    mockFetch([{ status: 429, body: {}, headers: { "retry-after": "12" } }]);
    await assert.rejects(
      callPosthog(access, { method: "GET", api: "app", path: "/x" }, options),
      (error: unknown) => {
        assert.ok(error instanceof PosthogError);
        assert.equal(error.retryAfter, 12);
        assert.match(error.message, /Try again in 12 seconds/);
        return true;
      },
    );
  });

  it("gives an empty object for HTTP 204", async () => {
    mockFetch([{ status: 204 }]);
    assert.deepEqual(
      await callPosthog(access, { method: "DELETE", api: "app", path: "/x" }, options),
      {},
    );
  });
});

describe("posthog lists", () => {
  it("follows offset pages and stops at the limit", async () => {
    const calls = mockFetch([
      { body: { results: [1, 2], next: `${APP}/persons/?limit=2&offset=2` } },
      { body: { results: [3, 4], next: `${APP}/persons/?limit=1&offset=4` } },
    ]);
    const items = await callPosthogList(
      access,
      { method: "GET", api: "app", path: "/api/projects/42/persons/" },
      { mode: "paged", pageMax: 2 },
      3,
      options,
    );
    assert.deepEqual(items, [1, 2, 3]);
    assert.equal(calls[0]?.url, "https://us.posthog.com/api/projects/42/persons/?limit=2");
    assert.equal(calls[1]?.url, "https://us.posthog.com/api/projects/42/persons/?limit=1&offset=2");
  });

  it("follows a cursor and stops when there is no next page", async () => {
    const calls = mockFetch([
      { body: { results: ["a"], next: `${APP}/groups/?cursor=abc` } },
      { body: { results: ["b"], next: null } },
    ]);
    const items = await callPosthogList(
      access,
      { method: "GET", api: "app", path: "/api/projects/42/groups/" },
      { mode: "paged" },
      null,
      options,
    );
    assert.deepEqual(items, ["a", "b"]);
    assert.match(calls[1]?.url ?? "", /cursor=abc/);
  });

  it("reads a plain list", async () => {
    mockFetch([{ body: [{ group_type_index: 0 }] }]);
    const items = await callPosthogList(
      access,
      { method: "GET", api: "app", path: "/api/projects/42/groups_types/" },
      { mode: "all" },
      null,
      options,
    );
    assert.deepEqual(items, [{ group_type_index: 0 }]);
  });
});

type Case = {
  config: Record<string, unknown>;
  method: string;
  url: string;
  body?: unknown;
};

const cases: Case[] = [
  // event
  {
    config: {
      resource: "event",
      operation: "capture",
      event: "clicked",
      distinct_id: "u1",
      properties: '{"a":1}',
      timestamp: "2026-01-01T00:00:00Z",
      uuid: "id-1",
    },
    method: "POST",
    url: `${INGEST}/i/v0/e/`,
    body: {
      api_key: "phc_pub",
      event: "clicked",
      distinct_id: "u1",
      properties: { a: 1 },
      timestamp: "2026-01-01T00:00:00Z",
      uuid: "id-1",
    },
  },
  {
    config: {
      resource: "event",
      operation: "batch",
      batch: '[{"event":"a","distinct_id":"u1"}]',
    },
    method: "POST",
    url: `${INGEST}/batch/`,
    body: { api_key: "phc_pub", batch: [{ event: "a", distinct_id: "u1" }] },
  },
  {
    config: {
      resource: "event",
      operation: "identify",
      distinct_id: "u1",
      set: '{"email":"a@b.c"}',
      set_once: '{"plan":"free"}',
      anon_distinct_id: "anon",
    },
    method: "POST",
    url: `${INGEST}/i/v0/e/`,
    body: {
      api_key: "phc_pub",
      event: "$identify",
      distinct_id: "u1",
      properties: {
        $set: { email: "a@b.c" },
        $set_once: { plan: "free" },
        $anon_distinct_id: "anon",
      },
    },
  },
  {
    config: { resource: "event", operation: "alias", distinct_id: "u1", alias: "u2" },
    method: "POST",
    url: `${INGEST}/i/v0/e/`,
    body: {
      api_key: "phc_pub",
      event: "$create_alias",
      distinct_id: "u1",
      properties: { distinct_id: "u1", alias: "u2" },
    },
  },
  {
    config: {
      resource: "event",
      operation: "groupIdentify",
      distinct_id: "u1",
      group_type: "company",
      group_key: "acme",
      group_set: '{"size":5}',
    },
    method: "POST",
    url: `${INGEST}/i/v0/e/`,
    body: {
      api_key: "phc_pub",
      event: "$groupidentify",
      distinct_id: "u1",
      properties: { $group_type: "company", $group_key: "acme", $group_set: { size: 5 } },
    },
  },
  {
    config: {
      resource: "event",
      operation: "get",
      id: "e1",
      queryFilters: { include_person: true },
    },
    method: "GET",
    url: `${APP}/events/e1/?include_person=true`,
  },
  {
    config: {
      resource: "event",
      operation: "getAll",
      queryFilters: { event: "x", distinct_id: "u1", after: "2026-01-01", search: "ignored" },
    },
    method: "GET",
    url: `${APP}/events/?after=2026-01-01&distinct_id=u1&event=x&limit=50`,
  },
  // person
  {
    config: { resource: "person", operation: "get", id: "p1" },
    method: "GET",
    url: `${APP}/persons/p1/`,
  },
  {
    config: { resource: "person", operation: "getAll", queryFilters: { email: "a@b.c" } },
    method: "GET",
    url: `${APP}/persons/?email=a%40b.c&limit=50`,
  },
  {
    config: { resource: "person", operation: "update", id: "p1", properties: '{"a":1}' },
    method: "PATCH",
    url: `${APP}/persons/p1/`,
    body: { properties: { a: 1 } },
  },
  {
    config: { resource: "person", operation: "updateProperty", id: "p1", key: "age", value: "5" },
    method: "POST",
    url: `${APP}/persons/p1/update_property/`,
    body: { key: "age", value: 5 },
  },
  {
    config: { resource: "person", operation: "deleteProperty", id: "p1", key: "age" },
    method: "POST",
    url: `${APP}/persons/p1/delete_property/`,
    body: { $unset: "age" },
  },
  {
    config: {
      resource: "person",
      operation: "split",
      id: "p1",
      main_distinct_id: "a",
      distinct_ids_to_split: "b, c",
    },
    method: "POST",
    url: `${APP}/persons/p1/split/`,
    body: { main_distinct_id: "a", distinct_ids_to_split: ["b", "c"] },
  },
  {
    config: {
      resource: "person",
      operation: "bulkDelete",
      ids: "u1,u2",
      delete_events: true,
      keep_person: false,
    },
    method: "POST",
    url: `${APP}/persons/bulk_delete/`,
    body: { ids: ["u1", "u2"], delete_events: true, keep_person: false },
  },
  // feature flag
  {
    config: {
      resource: "featureFlag",
      operation: "create",
      key: "new-ui",
      name: "New UI",
      active: true,
      tags: "a,b",
      filters: '{"groups":[{"rollout_percentage":50}]}',
      body: '{"ensure_experience_continuity":true,"name":"replaced"}',
    },
    method: "POST",
    url: `${APP}/feature_flags/`,
    body: {
      ensure_experience_continuity: true,
      key: "new-ui",
      name: "New UI",
      filters: { groups: [{ rollout_percentage: 50 }] },
      active: true,
      tags: ["a", "b"],
    },
  },
  {
    config: { resource: "featureFlag", operation: "get", id: "3" },
    method: "GET",
    url: `${APP}/feature_flags/3/`,
  },
  {
    config: {
      resource: "featureFlag",
      operation: "getAll",
      queryFilters: { active: true, search: "ui", key: "k" },
    },
    method: "GET",
    url: `${APP}/feature_flags/?active=true&key=k&search=ui&limit=50`,
  },
  {
    config: { resource: "featureFlag", operation: "update", id: "3", active: false },
    method: "PATCH",
    url: `${APP}/feature_flags/3/`,
    body: { active: false },
  },
  {
    config: { resource: "featureFlag", operation: "delete", id: "3" },
    method: "PATCH",
    url: `${APP}/feature_flags/3/`,
    body: { deleted: true },
  },
  {
    config: {
      resource: "featureFlag",
      operation: "evaluate",
      distinct_id: "u1",
      groups: '{"company":"acme"}',
      person_properties: '{"plan":"pro"}',
      group_properties: '{"company":{"size":5}}',
      flag_keys_to_evaluate: "a, b",
    },
    method: "POST",
    url: `${INGEST}/flags/?v=2`,
    body: {
      api_key: "phc_pub",
      distinct_id: "u1",
      groups: { company: "acme" },
      person_properties: { plan: "pro" },
      group_properties: { company: { size: 5 } },
      flag_keys_to_evaluate: ["a", "b"],
    },
  },
  // cohort
  {
    config: {
      resource: "cohort",
      operation: "create",
      name: "Pros",
      description: "d",
      filters: '{"properties":{}}',
    },
    method: "POST",
    url: `${APP}/cohorts/`,
    body: { name: "Pros", description: "d", filters: { properties: {} } },
  },
  {
    config: { resource: "cohort", operation: "get", id: "5" },
    method: "GET",
    url: `${APP}/cohorts/5/`,
  },
  {
    config: { resource: "cohort", operation: "getAll", queryFilters: { search: "p" } },
    method: "GET",
    url: `${APP}/cohorts/?search=p&limit=50`,
  },
  {
    config: { resource: "cohort", operation: "update", id: "5", name: "New" },
    method: "PATCH",
    url: `${APP}/cohorts/5/`,
    body: { name: "New" },
  },
  {
    config: { resource: "cohort", operation: "delete", id: "5" },
    method: "PATCH",
    url: `${APP}/cohorts/5/`,
    body: { deleted: true },
  },
  {
    config: { resource: "cohort", operation: "getPersons", id: "5" },
    method: "GET",
    url: `${APP}/cohorts/5/persons/?limit=50`,
  },
  {
    config: { resource: "cohort", operation: "addPersons", id: "5", person_ids: "a,b" },
    method: "PATCH",
    url: `${APP}/cohorts/5/add_persons_to_static_cohort/`,
    body: { person_ids: ["a", "b"] },
  },
  {
    config: { resource: "cohort", operation: "removePerson", id: "5", person_id: "a" },
    method: "PATCH",
    url: `${APP}/cohorts/5/remove_person_from_static_cohort/`,
    body: { person_id: "a" },
  },
  // insight
  {
    config: {
      resource: "insight",
      operation: "create",
      name: "Pageviews",
      query: '{"kind":"InsightVizNode"}',
      tags: "x",
    },
    method: "POST",
    url: `${APP}/insights/`,
    body: { name: "Pageviews", query: { kind: "InsightVizNode" }, tags: ["x"] },
  },
  {
    config: { resource: "insight", operation: "get", id: "9" },
    method: "GET",
    url: `${APP}/insights/9/`,
  },
  {
    config: {
      resource: "insight",
      operation: "getAll",
      queryFilters: { saved: true, short_id: "s" },
    },
    method: "GET",
    url: `${APP}/insights/?saved=true&short_id=s&limit=50`,
  },
  {
    config: { resource: "insight", operation: "update", id: "9", description: "d" },
    method: "PATCH",
    url: `${APP}/insights/9/`,
    body: { description: "d" },
  },
  {
    config: { resource: "insight", operation: "delete", id: "9" },
    method: "PATCH",
    url: `${APP}/insights/9/`,
    body: { deleted: true },
  },
  // dashboard
  {
    config: { resource: "dashboard", operation: "create", name: "Main", tags: "a" },
    method: "POST",
    url: `${APP}/dashboards/`,
    body: { name: "Main", tags: ["a"] },
  },
  {
    config: { resource: "dashboard", operation: "get", id: "2" },
    method: "GET",
    url: `${APP}/dashboards/2/`,
  },
  {
    config: { resource: "dashboard", operation: "getAll", queryFilters: { pinned: true } },
    method: "GET",
    url: `${APP}/dashboards/?pinned=true&limit=50`,
  },
  {
    config: { resource: "dashboard", operation: "update", id: "2", name: "Main 2" },
    method: "PATCH",
    url: `${APP}/dashboards/2/`,
    body: { name: "Main 2" },
  },
  {
    config: { resource: "dashboard", operation: "delete", id: "2" },
    method: "PATCH",
    url: `${APP}/dashboards/2/`,
    body: { deleted: true },
  },
  // annotation
  {
    config: {
      resource: "annotation",
      operation: "create",
      content: "Launch",
      date_marker: "2026-02-01T00:00:00Z",
      scope: "project",
    },
    method: "POST",
    url: `${APP}/annotations/`,
    body: { content: "Launch", date_marker: "2026-02-01T00:00:00Z", scope: "project" },
  },
  {
    config: { resource: "annotation", operation: "get", id: "4" },
    method: "GET",
    url: `${APP}/annotations/4/`,
  },
  {
    config: { resource: "annotation", operation: "getAll", queryFilters: { search: "l" } },
    method: "GET",
    url: `${APP}/annotations/?search=l&limit=50`,
  },
  {
    config: { resource: "annotation", operation: "update", id: "4", content: "Release" },
    method: "PATCH",
    url: `${APP}/annotations/4/`,
    body: { content: "Release" },
  },
  {
    config: { resource: "annotation", operation: "delete", id: "4" },
    method: "PATCH",
    url: `${APP}/annotations/4/`,
    body: { deleted: true },
  },
  // action
  {
    config: {
      resource: "action",
      operation: "create",
      name: "Signed up",
      body: '{"steps":[{"event":"signup"}]}',
    },
    method: "POST",
    url: `${APP}/actions/`,
    body: { steps: [{ event: "signup" }], name: "Signed up" },
  },
  {
    config: { resource: "action", operation: "get", id: "6" },
    method: "GET",
    url: `${APP}/actions/6/`,
  },
  {
    config: { resource: "action", operation: "getAll", queryFilters: { ordering: "-created_at" } },
    method: "GET",
    url: `${APP}/actions/?ordering=-created_at&limit=50`,
  },
  {
    config: { resource: "action", operation: "update", id: "6", name: "X" },
    method: "PATCH",
    url: `${APP}/actions/6/`,
    body: { name: "X" },
  },
  {
    config: { resource: "action", operation: "delete", id: "6" },
    method: "PATCH",
    url: `${APP}/actions/6/`,
    body: { deleted: true },
  },
  // query
  {
    config: {
      resource: "query",
      operation: "run",
      hogql: "SELECT 1",
      name: "n",
      refresh: "blocking",
      client_query_id: "q1",
      async: false,
    },
    method: "POST",
    url: `${APP}/query/`,
    body: {
      query: { kind: "HogQLQuery", query: "SELECT 1" },
      name: "n",
      refresh: "blocking",
      client_query_id: "q1",
      async: false,
    },
  },
  {
    config: { resource: "query", operation: "run", query: '{"kind":"EventsQuery"}' },
    method: "POST",
    url: `${APP}/query/`,
    body: { query: { kind: "EventsQuery" } },
  },
  {
    config: { resource: "query", operation: "get", id: "q1" },
    method: "GET",
    url: `${APP}/query/q1/`,
  },
  {
    config: { resource: "query", operation: "cancel", id: "q1" },
    method: "DELETE",
    url: `${APP}/query/q1/`,
  },
  // experiment
  {
    config: {
      resource: "experiment",
      operation: "create",
      name: "Test",
      feature_flag_key: "test-flag",
      type: "product",
      body: '{"parameters":{"minimum_detectable_effect":1}}',
    },
    method: "POST",
    url: `${APP}/experiments/`,
    body: {
      parameters: { minimum_detectable_effect: 1 },
      name: "Test",
      feature_flag_key: "test-flag",
      type: "product",
    },
  },
  {
    config: { resource: "experiment", operation: "get", id: "8" },
    method: "GET",
    url: `${APP}/experiments/8/`,
  },
  {
    config: { resource: "experiment", operation: "getAll", queryFilters: { status: "running" } },
    method: "GET",
    url: `${APP}/experiments/?status=running&limit=50`,
  },
  {
    config: { resource: "experiment", operation: "update", id: "8", description: "d" },
    method: "PATCH",
    url: `${APP}/experiments/8/`,
    body: { description: "d" },
  },
  {
    config: { resource: "experiment", operation: "delete", id: "8" },
    method: "PATCH",
    url: `${APP}/experiments/8/`,
    body: { deleted: true },
  },
  ...(["launch", "pause", "resume", "reset"] as const).map((operation) => ({
    config: { resource: "experiment", operation, id: "8" },
    method: "POST",
    url: `${APP}/experiments/8/${operation}/`,
  })),
  {
    config: {
      resource: "experiment",
      operation: "end",
      id: "8",
      conclusion: "won",
      conclusion_comment: "ok",
    },
    method: "POST",
    url: `${APP}/experiments/8/end/`,
    body: { conclusion: "won", conclusion_comment: "ok" },
  },
  {
    config: { resource: "experiment", operation: "archive", id: "8", disable_feature_flag: true },
    method: "POST",
    url: `${APP}/experiments/8/archive/`,
    body: { disable_feature_flag: true },
  },
  {
    config: { resource: "experiment", operation: "duplicate", id: "8", name: "Copy" },
    method: "POST",
    url: `${APP}/experiments/8/duplicate/`,
    body: { name: "Copy" },
  },
  {
    config: {
      resource: "experiment",
      operation: "shipVariant",
      id: "8",
      variant_key: "test",
      release_to_everyone: true,
    },
    method: "POST",
    url: `${APP}/experiments/8/ship_variant/`,
    body: { variant_key: "test", release_to_everyone: true },
  },
  // survey
  {
    config: {
      resource: "survey",
      operation: "create",
      name: "NPS",
      type: "popover",
      questions: '[{"type":"open","question":"Why?"}]',
    },
    method: "POST",
    url: `${APP}/surveys/`,
    body: { name: "NPS", type: "popover", questions: [{ type: "open", question: "Why?" }] },
  },
  {
    config: { resource: "survey", operation: "get", id: "s1" },
    method: "GET",
    url: `${APP}/surveys/s1/`,
  },
  {
    config: { resource: "survey", operation: "getAll", queryFilters: { archived: false } },
    method: "GET",
    url: `${APP}/surveys/?archived=false&limit=50`,
  },
  {
    config: { resource: "survey", operation: "update", id: "s1", name: "NPS 2" },
    method: "PATCH",
    url: `${APP}/surveys/s1/`,
    body: { name: "NPS 2" },
  },
  {
    config: { resource: "survey", operation: "delete", id: "s1" },
    method: "DELETE",
    url: `${APP}/surveys/s1/`,
  },
  {
    config: { resource: "survey", operation: "launch", id: "s1" },
    method: "POST",
    url: `${APP}/surveys/s1/launch/`,
  },
  {
    config: { resource: "survey", operation: "stop", id: "s1" },
    method: "POST",
    url: `${APP}/surveys/s1/stop/`,
  },
  {
    config: {
      resource: "survey",
      operation: "getResponses",
      id: "s1",
      queryFilters: { since: "2026-01-01", score_gte: 7 },
    },
    method: "GET",
    url: `${APP}/surveys/s1/responses/?score_gte=7&since=2026-01-01&limit=50`,
  },
  {
    config: {
      resource: "survey",
      operation: "getStats",
      id: "s1",
      queryFilters: { date_from: "2026-01-01", include_per_question_stats: true },
    },
    method: "GET",
    url: `${APP}/surveys/s1/stats/?date_from=2026-01-01&include_per_question_stats=true`,
  },
  // session recording
  {
    config: { resource: "sessionRecording", operation: "get", id: "r1" },
    method: "GET",
    url: `${APP}/session_recordings/r1/`,
  },
  {
    config: { resource: "sessionRecording", operation: "getAll" },
    method: "GET",
    url: `${APP}/session_recordings/?limit=50`,
  },
  {
    config: { resource: "sessionRecording", operation: "update", id: "r1", body: '{"person":1}' },
    method: "PATCH",
    url: `${APP}/session_recordings/r1/`,
    body: { person: 1 },
  },
  {
    config: { resource: "sessionRecording", operation: "delete", id: "r1" },
    method: "DELETE",
    url: `${APP}/session_recordings/r1/`,
  },
  {
    config: {
      resource: "sessionRecording",
      operation: "getConsoleLogs",
      id: "r1",
      queryFilters: { level: "error" },
    },
    method: "GET",
    url: `${APP}/session_recordings/r1/console_logs/?level=error&limit=50`,
  },
  // group
  {
    config: {
      resource: "group",
      operation: "create",
      group_type_index: 0,
      group_key: "acme",
      group_properties: '{"size":5}',
    },
    method: "POST",
    url: `${APP}/groups/`,
    body: { group_type_index: 0, group_key: "acme", group_properties: { size: 5 } },
  },
  {
    config: {
      resource: "group",
      operation: "getAll",
      group_type_index: 0,
      queryFilters: { search: "a" },
    },
    method: "GET",
    url: `${APP}/groups/?search=a&group_type_index=0&limit=50`,
  },
  {
    config: { resource: "group", operation: "find", group_type_index: 0, group_key: "acme" },
    method: "GET",
    url: `${APP}/groups/find/?group_type_index=0&group_key=acme`,
  },
  {
    config: {
      resource: "group",
      operation: "updateProperty",
      group_type_index: 0,
      group_key: "acme",
      key: "size",
      value: "6",
    },
    method: "POST",
    url: `${APP}/groups/update_property/?group_type_index=0&group_key=acme`,
    body: { key: "size", value: 6 },
  },
  {
    config: {
      resource: "group",
      operation: "deleteProperty",
      group_type_index: 0,
      group_key: "acme",
      key: "size",
    },
    method: "POST",
    url: `${APP}/groups/delete_property/?group_type_index=0&group_key=acme`,
    body: { $unset: "size" },
  },
  {
    config: { resource: "group", operation: "getRelated", group_type_index: 0, group_key: "acme" },
    method: "GET",
    url: `${APP}/groups/related/?group_type_index=0&id=acme`,
  },
  {
    config: { resource: "group", operation: "getTypes" },
    method: "GET",
    url: `${APP}/groups_types/`,
  },
];

describe("posthog operations", () => {
  it("has a case for every operation", () => {
    const covered = new Set(cases.map((c) => `${c.config.resource}.${c.config.operation}`));
    for (const [resource, operations] of Object.entries(OPERATIONS_OF)) {
      for (const operation of operations) {
        assert.ok(covered.has(`${resource}.${operation}`), `no test for ${resource}.${operation}`);
      }
    }
  });

  for (const testCase of cases) {
    const name = `${testCase.config.resource}.${testCase.config.operation}`;
    it(`sends ${name}`, async () => {
      const calls = mockFetch([{ body: { results: [], id: 1 } }]);
      await run(testCase.config);
      const call = calls[0];
      assert.equal(call?.init.method, testCase.method);
      const url = new URL(call?.url ?? "");
      const wanted = new URL(testCase.url);
      assert.equal(url.origin + url.pathname, wanted.origin + wanted.pathname);
      assert.deepEqual(
        [...url.searchParams.entries()].sort(),
        [...wanted.searchParams.entries()].sort(),
      );
      if (testCase.body === undefined) assert.equal(call?.init.body, undefined);
      else assert.deepEqual(bodyOf(call), testCase.body);
      const headers = call?.init.headers as Record<string, string>;
      if (url.origin === "https://us.i.posthog.com") assert.equal(headers.authorization, undefined);
      else assert.equal(headers.authorization, "Bearer phx_secret");
    });
  }
});

describe("posthog node", () => {
  it("returns success for an empty answer and items for a list", async () => {
    mockFetch([{ status: 204 }]);
    const done = await run({ resource: "survey", operation: "delete", id: "s1" });
    assert.deepEqual(done, { port: "out", data: { success: true } });

    mockFetch([{ body: { results: [{ id: 1 }], next: null } }]);
    const list = await run({ resource: "person", operation: "getAll", returnAll: true });
    assert.deepEqual(list, { port: "out", data: [{ id: 1 }] });
  });

  it("needs the project API key for a public endpoint", () => {
    const config = posthogConfig.parse({
      resource: "event",
      operation: "capture",
      event: "a",
      distinct_id: "u",
    });
    assert.throws(
      () => buildRequest(config, { projectId: "1", projectApiKey: undefined }),
      /projectApiKey/,
    );
  });

  it("needs an ID, and encodes it", () => {
    const missing = posthogConfig.parse({ resource: "cohort", operation: "get" });
    assert.throws(() => buildRequest(missing, access), /needs "id"/);
    const odd = posthogConfig.parse({ resource: "cohort", operation: "get", id: "a/b" });
    assert.equal(buildRequest(odd, access).call.path, "/api/projects/42/cohorts/a%2Fb/");
  });

  it("rejects bad JSON", () => {
    const config = posthogConfig.parse({
      resource: "event",
      operation: "capture",
      event: "a",
      distinct_id: "u",
      properties: "[1]",
    });
    assert.throws(() => buildRequest(config, access), /must be a JSON object/);
  });

  it("splits comma text", () => {
    assert.deepEqual(listOf(" a, ,b "), ["a", "b"]);
  });

  it("fails without a credential of the right type", async () => {
    await assert.rejects(
      run({ resource: "event", operation: "getAll" }, null),
      /needs a PostHog credential/,
    );
  });
});
