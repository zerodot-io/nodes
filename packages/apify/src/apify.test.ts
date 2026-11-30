// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { loadOptionsProblems, type NodeDefinition } from "@zerodot/node-sdk";
import {
  APIFY_API_CREDENTIAL,
  APIFY_OAUTH2_CREDENTIAL,
  ApifyError,
  apifyAccess,
  callApify,
  pollRun,
  sendApify,
  urlOf,
} from "./api";
import { apifyConfig, OPERATIONS_OF, RESOURCES } from "./config";
import { credentialTypes, nodes } from "./index";
import { buildRequest, type Plan } from "./request";
import {
  checkApifyEvent,
  conditionOf,
  idempotencyKey,
  normalizeEventTypes,
  triggerConfig,
} from "./trigger";

const signal = new AbortController().signal;
const sleep = async () => {};
const TOKEN = `${"a".repeat(6)}_token`;
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: APIFY_API_CREDENTIAL, data: { apiKey: TOKEN } };
const oauthCredential: Cred = {
  type: APIFY_OAUTH2_CREDENTIAL,
  data: { accessToken: "oauth-token" },
};
const API = "https://api.apify.com";

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };
type Answer = {
  body?: unknown;
  status?: number;
  headers?: Record<string, string>;
  bytes?: Uint8Array;
};

/** Answers each call with the first handler that matches `METHOD url`. Else it fails the test. */
function mockApify(routes: [string | RegExp, Answer | (() => Answer)][]) {
  const calls: Call[] = [];
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    const method = init.method ?? "GET";
    const key = `${method} ${String(url)}`;
    calls.push({
      url: String(url),
      method,
      headers: init.headers as Record<string, string>,
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
    });
    const route = routes.find(([pattern]) =>
      typeof pattern === "string" ? pattern === key : pattern.test(key),
    );
    if (!route) throw new Error(`no route for ${key}`);
    const answer = typeof route[1] === "function" ? route[1]() : route[1];
    const payload =
      answer.bytes ?? (answer.status === 204 ? null : JSON.stringify(answer.body ?? {}));
    return new Response(payload, {
      status: answer.status ?? 200,
      headers: answer.headers ?? (answer.bytes ? {} : { "content-type": "application/json" }),
    });
  });
  return calls;
}

const run = async (config: Record<string, unknown>, cred = credential) => {
  const definition = def("apify.api");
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

const build = (config: Record<string, unknown>) => buildRequest(apifyConfig.parse(config));
const callOf = (plan: Plan) => {
  assert.ok(plan.kind === "call" || plan.kind === "run" || plan.kind === "record");
  return plan.call;
};

afterEach(() => mock.restoreAll());

describe("apify access", () => {
  it("reads the token of each credential type", () => {
    assert.deepEqual(apifyAccess(credential), { token: TOKEN });
    assert.deepEqual(apifyAccess(oauthCredential), { token: "oauth-token" });
  });

  it("needs an Apify credential with a token", () => {
    assert.throws(() => apifyAccess(null), /Apify credential/);
    assert.throws(() => apifyAccess({ type: APIFY_API_CREDENTIAL, data: {} }), /no "apiKey"/);
    assert.throws(() => apifyAccess({ type: APIFY_OAUTH2_CREDENTIAL, data: {} }), /not connected/);
  });

  it("sends the token only to Apify hosts", () => {
    assert.equal(urlOf({ method: "GET", path: "/v2/users/me" }).href, `${API}/v2/users/me`);
    assert.equal(
      urlOf({ method: "GET", path: "/x", origin: "https://abc--my.apify.actor" }).origin,
      "https://abc--my.apify.actor",
    );
    assert.throws(
      () => urlOf({ method: "GET", path: "/", origin: "https://evil.example.com" }),
      /can go only/,
    );
    assert.throws(
      () => urlOf({ method: "GET", path: "/", origin: "http://abc.apify.actor" }),
      /can go only/,
    );
  });
});

describe("apify credentials", () => {
  it("has an API key type and an OAuth2 type", () => {
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      [APIFY_API_CREDENTIAL, APIFY_OAUTH2_CREDENTIAL],
    );
    const oauth = credentialTypes[1]?.oauth2;
    assert.deepEqual(oauth, {
      authUrl: "https://console.apify.com/authorize/oauth",
      tokenUrl: "https://console-backend.apify.com/oauth/apps/token",
      scopes: ["profile", "full_api_access"],
      authentication: "header",
      pkce: true,
    });
    assert.deepEqual(credentialTypes[0]?.secretFields, ["apiKey"]);
  });

  it("tests a credential with GET /v2/users/me", async () => {
    const calls = mockApify([[`GET ${API}/v2/users/me`, { body: { data: { username: "ada" } } }]]);
    await credentialTypes[0]?.test?.(credential);
    assert.equal(calls[0]?.headers.authorization, `Bearer ${TOKEN}`);
    mockApify([
      [/users\/me/, { status: 401, body: { error: { type: "token-not-valid", message: "Bad" } } }],
    ]);
    await assert.rejects(
      async () => await credentialTypes[1]?.test?.(oauthCredential),
      /Bad. Apify did not accept the token/,
    );
  });
});

describe("apify config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(apifyConfig.safeParse({ resource: "actor", operation: "abort" }).success, false);
    assert.equal(apifyConfig.safeParse({ resource: "actorRun", operation: "abort" }).success, true);
  });

  it("has a label and a hint for each option of each select", () => {
    const operations = [...new Set(Object.values(OPERATIONS_OF).flat())];
    const selects: Record<string, readonly string[]> = {
      resource: RESOURCES,
      operation: operations,
      authentication: ["apifyApi", "apifyOAuth2Api"],
    };
    for (const [key, values] of Object.entries(selects)) {
      const meta = (apifyConfig.shape as Record<string, { meta(): unknown }>)[key]?.meta() as {
        labels?: Record<string, string>;
        hints?: Record<string, string>;
      };
      for (const value of values) {
        assert.ok(meta.labels?.[value], `${key}.${value} label`);
        assert.ok(meta.hints?.[value], `${key}.${value} hint`);
      }
    }
  });

  it("has one action for each operation", () => {
    const actions = def("apify.api").actions ?? [];
    const pairs = Object.entries(OPERATIONS_OF).flatMap(([resource, ops]) =>
      ops.map((operation) => `${resource}.${operation}`),
    );
    assert.deepEqual(
      actions.map((action) => `${action.config.resource}.${action.config.operation}`).sort(),
      pairs.sort(),
    );
  });

  it("uses the defaults of the Apify node", () => {
    const parsed = apifyConfig.parse({});
    assert.equal(parsed.authentication, "apifyApi");
    assert.equal(parsed.memory, "1024");
    assert.equal(parsed.waitForFinish, true);
    assert.equal(parsed.limit, 50);
    assert.equal(parsed.useCustomBody, false);
  });
});

describe("apify request: actors", () => {
  it("runs an Actor", () => {
    const plan = build({
      resource: "actor",
      operation: "run",
      actorId: "apify~web-scraper",
      customBody: '{"startUrls":[{"url":"https://a.co"}]}',
      timeout: 120,
      memory: "2048",
      maxTotalChargeUsd: 5,
      build: "beta",
    });
    assert.ok(plan.kind === "run");
    assert.equal(plan.target, "actor");
    assert.equal(plan.id, "apify~web-scraper");
    assert.equal(plan.buildTag, "beta");
    assert.equal(plan.wait, true);
    assert.equal(plan.dataset, false);
    assert.equal(plan.call.method, "POST");
    assert.equal(plan.call.path, "/v2/acts/apify~web-scraper/runs");
    assert.deepEqual(plan.call.query, {
      timeout: 120,
      memory: 2048,
      maxTotalChargeUsd: 5,
      waitForFinish: 0,
    });
    assert.deepEqual(plan.call.body, { startUrls: [{ url: "https://a.co" }] });
  });

  it("does not wait when Wait for Finish is off, and leaves out an empty cost limit", () => {
    const plan = build({
      resource: "actor",
      operation: "run",
      actorId: "a",
      waitForFinish: false,
      maxTotalChargeUsd: 0,
    });
    assert.ok(plan.kind === "run");
    assert.equal(plan.wait, false);
    assert.equal(plan.call.query?.maxTotalChargeUsd, undefined);
    assert.equal(plan.call.query?.timeout, undefined);
    assert.deepEqual(plan.call.body, {});
  });

  it("takes the ID from a URL of Apify Console", () => {
    const plan = build({
      resource: "actor",
      operation: "run",
      actorId: "https://console.apify.com/actors/AtBpiepuIUNs2k2ku/input",
    });
    assert.equal(callOf(plan).path, "/v2/acts/AtBpiepuIUNs2k2ku/runs");
  });

  it("runs an Actor and gets the dataset", () => {
    const plan = build({
      resource: "actor",
      operation: "runAndGetDataset",
      actorId: "a~b",
      waitForFinish: false,
    });
    assert.ok(plan.kind === "run");
    assert.equal(plan.wait, true);
    assert.equal(plan.dataset, true);
    assert.equal(plan.call.path, "/v2/acts/a~b/runs");
  });

  it("rejects bad input JSON and a missing Actor", () => {
    assert.throws(
      () => build({ resource: "actor", operation: "run", actorId: "a", customBody: "{nope" }),
      /"customBody" must be a JSON object/,
    );
    assert.throws(
      () => build({ resource: "actor", operation: "run", actorId: "a", customBody: "[1]" }),
      /JSON object/,
    );
    assert.throws(() => build({ resource: "actor", operation: "run" }), /needs "actorId"/);
    assert.throws(() => build({ resource: "actor", operation: "run", actorId: ".." }), /not valid/);
  });

  it("gets the last run of an Actor", () => {
    const plan = build({
      resource: "actor",
      operation: "getLastRun",
      userActorId: "a~b",
      status: "FAILED",
    });
    assert.deepEqual(callOf(plan), {
      method: "GET",
      path: "/v2/acts/a~b/runs/last",
      query: { status: "FAILED" },
    });
    assert.equal(
      callOf(build({ resource: "actor", operation: "getLastRun", userActorId: "a" })).query?.status,
      "SUCCEEDED",
    );
  });

  it("plans a Server Actor request", () => {
    const plan = build({
      resource: "actor",
      operation: "sendServerActorRequest",
      actorId: "a~b",
      endpointMethod: "POST",
      endpointPath: "//search",
      endpointQuery: '{"limit":10}',
      endpointBody: '{"q":"x"}',
    });
    assert.deepEqual(plan, {
      kind: "server",
      actorId: "a~b",
      method: "POST",
      path: "/search",
      query: { limit: 10 },
      body: { q: "x" },
    });
    const get = build({ resource: "actor", operation: "sendServerActorRequest", actorId: "a" });
    assert.ok(get.kind === "server");
    assert.equal(get.body, undefined);
    assert.equal(get.path, "/");
  });

  it("plans a Web Fetch", () => {
    const plan = build({
      resource: "actor",
      operation: "webFetch",
      url: "https://example.com/page",
      formats: ["markdown", "links"],
      headers: '{"Accept-Language":"fr-FR"}',
    });
    const call = callOf(plan);
    assert.equal(call.method, "POST");
    assert.equal(call.origin, "https://web-fetch.apify.actor");
    assert.deepEqual(call.body, {
      url: "https://example.com/page",
      formats: ["markdown", "links"],
      headers: { "Accept-Language": "fr-FR" },
    });
    const plain = callOf(
      build({ resource: "actor", operation: "webFetch", url: "https://example.com" }),
    );
    assert.deepEqual(plain.body, { url: "https://example.com", formats: ["markdown"] });
    assert.throws(
      () => build({ resource: "actor", operation: "webFetch", url: "ftp://x.com" }),
      /not a valid URL/,
    );
    assert.throws(
      () => build({ resource: "actor", operation: "webFetch", url: "http://localhost" }),
      /not a valid URL/,
    );
    assert.throws(
      () => build({ resource: "actor", operation: "webFetch", url: "https://a.co", headers: "[]" }),
      /Headers/,
    );
  });
});

describe("apify request: tasks", () => {
  it("runs a task without custom input", () => {
    const plan = build({
      resource: "actorTask",
      operation: "run",
      actorTaskId: "janedoe~my-task",
      customBody: '{"ignored":true}',
      build: "latest",
    });
    assert.ok(plan.kind === "run");
    assert.equal(plan.target, "actorTask");
    assert.equal(plan.call.method, "POST");
    assert.equal(plan.call.path, "/v2/actor-tasks/janedoe~my-task/runs");
    assert.deepEqual(plan.call.query, {
      timeout: undefined,
      memory: 1024,
      maxTotalChargeUsd: undefined,
      waitForFinish: 0,
      build: "latest",
    });
    assert.deepEqual(plan.call.body, {});
  });

  it("runs a task with custom input", () => {
    const plan = build({
      resource: "actorTask",
      operation: "runAndGetDataset",
      actorTaskId: "https://console.apify.com/actors/tasks/WAtmhr6rhfBnwqKDY/input",
      useCustomBody: true,
      customBody: '{"maxItems":5}',
    });
    assert.ok(plan.kind === "run");
    assert.equal(plan.call.path, "/v2/actor-tasks/WAtmhr6rhfBnwqKDY/runs");
    assert.deepEqual(plan.call.body, { maxItems: 5 });
    assert.equal(plan.dataset, true);
    assert.equal(plan.wait, true);
  });
});

describe("apify request: runs, datasets, records", () => {
  it("gets one run", () => {
    assert.deepEqual(
      callOf(build({ resource: "actorRun", operation: "get", runId: "RDfcScrqIYHW0jfNF" })),
      {
        method: "GET",
        path: "/v2/actor-runs/RDfcScrqIYHW0jfNF",
      },
    );
    const fromUrl = build({
      resource: "actorRun",
      operation: "get",
      runId: "https://console.apify.com/actors/runs/RDfcScrqIYHW0jfNF#output",
    });
    assert.equal(callOf(fromUrl).path, "/v2/actor-runs/RDfcScrqIYHW0jfNF");
  });

  it("gets many runs with paging", () => {
    const plan = build({
      resource: "actorRun",
      operation: "getMany",
      limit: 10,
      offset: 20,
      desc: false,
    });
    assert.deepEqual(callOf(plan), {
      method: "GET",
      path: "/v2/actor-runs",
      query: { limit: 10, offset: 20, desc: false, status: "SUCCEEDED" },
    });
    assert.ok(plan.kind === "call" && plan.output === "items");
  });

  it("gets the runs of an Actor, for all statuses by default", () => {
    const plan = build({ resource: "actorRun", operation: "getManyForActor", userActorId: "a~b" });
    assert.deepEqual(callOf(plan), {
      method: "GET",
      path: "/v2/acts/a~b/runs",
      query: { limit: 50, offset: 0, desc: true, status: undefined },
    });
    const failed = build({
      resource: "actorRun",
      operation: "getManyForActor",
      userActorId: "a~b",
      status: "FAILED",
    });
    assert.equal(callOf(failed).query?.status, "FAILED");
  });

  it("aborts a run", () => {
    assert.deepEqual(
      callOf(build({ resource: "actorRun", operation: "abort", abortRunId: "r1" })),
      {
        method: "POST",
        path: "/v2/actor-runs/r1/abort",
        query: undefined,
      },
    );
    const graceful = build({
      resource: "actorRun",
      operation: "abort",
      abortRunId: "r1",
      gracefully: true,
    });
    assert.deepEqual(callOf(graceful).query, { gracefully: true });
    assert.throws(() => build({ resource: "actorRun", operation: "abort" }), /needs "abortRunId"/);
  });

  it("gets dataset items with paging and field lists", () => {
    const plan = build({
      resource: "dataset",
      operation: "getItems",
      datasetId: "ds1",
      offset: 5,
      limit: 100,
      options: { fields: " a, b ,,c", omit: "d" },
    });
    const call = callOf(plan);
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/v2/datasets/ds1/items");
    assert.deepEqual(call.query, { offset: 5, limit: 100, fields: "a,b,c", omit: "d" });
    assert.equal(call.timeoutMs, 600_000);
    assert.equal(urlOf(call).search, "?offset=5&limit=100&fields=a%2Cb%2Cc&omit=d");
    const plain = callOf(build({ resource: "dataset", operation: "getItems", datasetId: "ds1" }));
    assert.deepEqual(plain.query, { offset: 0, limit: 50, fields: undefined, omit: undefined });
    assert.throws(() => build({ resource: "dataset", operation: "getItems" }), /needs "datasetId"/);
  });

  it("gets a key-value store record", () => {
    const plan = build({
      resource: "keyValueStore",
      operation: "getRecord",
      storeId: "s1",
      recordKey: "my key/1",
    });
    assert.ok(plan.kind === "record");
    assert.equal(plan.call.method, "GET");
    assert.equal(plan.call.path, "/v2/key-value-stores/s1/records/my%20key%2F1");
    assert.throws(
      () => build({ resource: "keyValueStore", operation: "getRecord", storeId: "s1" }),
      /needs "recordKey"/,
    );
  });
});

describe("apify calls", () => {
  it("sends the token, the platform header, and a JSON body", async () => {
    const calls = mockApify([[/POST/, { body: { data: { id: "r" } } }]]);
    await callApify(
      { token: TOKEN },
      { method: "POST", path: "/v2/x", body: { a: 1 } },
      { signal },
    );
    assert.equal(calls[0]?.headers.authorization, `Bearer ${TOKEN}`);
    assert.equal(calls[0]?.headers["x-apify-integration-platform"], "zerodot");
    assert.equal(calls[0]?.headers["content-type"], "application/json");
    assert.deepEqual(calls[0]?.body, { a: 1 });
  });

  it("gives the Apify error without the token", async () => {
    mockApify([
      [
        /./,
        {
          status: 404,
          body: { error: { type: "record-not-found", message: "Actor was not found" } },
        },
      ],
    ]);
    await assert.rejects(
      async () =>
        await callApify({ token: TOKEN }, { method: "GET", path: "/v2/acts/x" }, { signal }),
      (error: unknown) => {
        assert.ok(error instanceof ApifyError);
        assert.equal(error.status, 404);
        assert.equal(error.type, "record-not-found");
        assert.match(error.message, /Actor was not found. Apify did not find the resource/);
        assert.ok(!error.message.includes(TOKEN));
        return true;
      },
    );
  });

  it("gives a link when an Actor needs approval", async () => {
    mockApify([
      [
        /./,
        {
          status: 403,
          body: {
            error: {
              type: "full-permission-actor-not-approved",
              message: "Needs approval",
              data: { approvalUrl: "https://console.apify.com/approve/1" },
            },
          },
        },
      ],
    ]);
    await assert.rejects(
      async () =>
        await callApify({ token: TOKEN }, { method: "POST", path: "/v2/acts/a/runs" }, { signal }),
      /https:\/\/console\.apify\.com\/approve\/1/,
    );
  });

  it("tries again after 429 and 5xx, with waits of 1 and 2 seconds", async () => {
    const answers: Answer[] = [{ status: 429 }, { status: 503 }, { body: { data: { ok: 1 } } }];
    const calls = mockApify([[/./, () => answers.shift() ?? {}]]);
    const waits: number[] = [];
    const answer = await callApify(
      { token: TOKEN },
      { method: "GET", path: "/v2/x" },
      {
        signal,
        sleep: async (ms) => {
          waits.push(ms);
        },
      },
    );
    assert.deepEqual(answer, { data: { ok: 1 } });
    assert.equal(calls.length, 3);
    assert.deepEqual(waits, [1000, 2000]);
  });

  it("gives the last answer after 5 tries", async () => {
    const calls = mockApify([[/./, { status: 500, body: { error: { message: "down" } } }]]);
    await assert.rejects(
      async () =>
        await callApify({ token: TOKEN }, { method: "GET", path: "/v2/x" }, { signal, sleep }),
      /failed \(500\). down/,
    );
    assert.equal(calls.length, 5);
  });

  it("does not try a POST again after a network error, and not at all with noRetry", async () => {
    let count = 0;
    mock.method(globalThis, "fetch", async () => {
      count++;
      throw new TypeError("fetch failed");
    });
    await assert.rejects(
      async () =>
        await sendApify({ token: TOKEN }, { method: "POST", path: "/v2/x" }, { signal, sleep }),
      /fetch failed/,
    );
    assert.equal(count, 1);
    count = 0;
    await assert.rejects(
      async () =>
        await sendApify({ token: TOKEN }, { method: "GET", path: "/v2/x" }, { signal, sleep }),
      /fetch failed/,
    );
    assert.equal(count, 5);
    count = 0;
    await assert.rejects(
      async () =>
        await sendApify(
          { token: TOKEN },
          { method: "GET", path: "/v2/x", noRetry: true },
          { signal, sleep },
        ),
      /fetch failed/,
    );
    assert.equal(count, 1);
  });

  it("reads a run until it ends", async () => {
    const states = ["READY", "RUNNING", "SUCCEEDED"];
    const calls = mockApify([
      [
        `GET ${API}/v2/actor-runs/r1`,
        () => ({
          body: { data: { id: "r1", status: states.shift(), options: { timeoutSecs: 60 } } },
        }),
      ],
    ]);
    const waits: number[] = [];
    const finished = await pollRun({ token: TOKEN }, "r1", {
      signal,
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    assert.equal(finished.status, "SUCCEEDED");
    assert.equal(calls.length, 3);
    assert.deepEqual(waits, [1000, 1000]);
  });

  it("stops waiting after the timeout of the run plus 5 minutes", async () => {
    mockApify([
      [/./, { body: { data: { id: "r1", status: "RUNNING", options: { timeoutSecs: 10 } } } }],
    ]);
    let time = 0;
    await assert.rejects(
      async () =>
        await pollRun({ token: TOKEN }, "r1", {
          signal,
          sleep: async () => {
            time += 100_000;
          },
          now: () => time,
        }),
      /Timed out after 400 seconds while it waited for run r1. The last status was RUNNING/,
    );
  });
});

describe("apify node: runs", () => {
  const actorRoutes: [string | RegExp, Answer | (() => Answer)][] = [
    [
      `GET ${API}/v2/acts/a~b`,
      { body: { data: { id: "A1", name: "b", taggedBuilds: { beta: { buildId: "B9" } } } } },
    ],
    [`GET ${API}/v2/acts/a~b/builds/default`, { body: { data: { buildNumber: "0.0.12" } } }],
    [`GET ${API}/v2/actor-builds/B9`, { body: { data: { buildNumber: "1.2.3" } } }],
  ];

  it("starts an Actor with the default build, and waits", async () => {
    const calls = mockApify([
      ...actorRoutes,
      [/^POST .*\/v2\/acts\/a~b\/runs/, { body: { data: { id: "R1", status: "READY" } } }],
      [
        `GET ${API}/v2/actor-runs/R1`,
        { body: { data: { id: "R1", status: "SUCCEEDED", defaultDatasetId: "D1" } } },
      ],
    ]);
    const result = await run({
      resource: "actor",
      operation: "run",
      actorId: "a~b",
      customBody: '{"q":1}',
      memory: "512",
    });
    assert.deepEqual(result.data, { id: "R1", status: "SUCCEEDED", defaultDatasetId: "D1" });
    const post = calls.find((call) => call.method === "POST");
    assert.equal(post?.url, `${API}/v2/acts/a~b/runs?memory=512&waitForFinish=0&build=0.0.12`);
    assert.deepEqual(post?.body, { q: 1 });
  });

  it("starts an Actor with the build of a tag, and does not wait", async () => {
    const calls = mockApify([
      ...actorRoutes,
      [/^POST/, { body: { data: { id: "R1", status: "READY" } } }],
    ]);
    const result = await run({
      resource: "actor",
      operation: "run",
      actorId: "a~b",
      build: "beta",
      waitForFinish: false,
    });
    assert.deepEqual(result.data, { id: "R1", status: "READY" });
    const post = calls.find((call) => call.method === "POST");
    assert.match(post?.url ?? "", /build=1\.2\.3/);
    assert.equal(calls.length, 3);
  });

  it("fails for a build tag that does not exist", async () => {
    mockApify([...actorRoutes]);
    await assert.rejects(
      async () => await run({ resource: "actor", operation: "run", actorId: "a~b", build: "nope" }),
      /Build tag 'nope' does not exist/,
    );
  });

  it("explains a missing default build", async () => {
    mockApify([
      actorRoutes[0] as [string, Answer],
      [
        /builds\/default/,
        { status: 403, body: { error: { type: "unknown-build-tag", message: "No build" } } },
      ],
    ]);
    await assert.rejects(
      async () => await run({ resource: "actor", operation: "run", actorId: "a~b" }),
      /has no build for its default build tag/,
    );
  });

  it("runs an Actor and gets the dataset items", async () => {
    const calls = mockApify([
      ...actorRoutes,
      [/^POST/, { body: { data: { id: "R1", status: "READY" } } }],
      [
        `GET ${API}/v2/actor-runs/R1`,
        { body: { data: { id: "R1", status: "SUCCEEDED", defaultDatasetId: "D1" } } },
      ],
      [`GET ${API}/v2/datasets/D1/items?format=json`, { body: [{ title: "x" }, { title: "y" }] }],
    ]);
    const result = await run({
      resource: "actor",
      operation: "runAndGetDataset",
      actorId: "a~b",
      waitForFinish: false,
    });
    assert.deepEqual(result.data, [{ title: "x" }, { title: "y" }]);
    assert.equal(calls.at(-1)?.url, `${API}/v2/datasets/D1/items?format=json`);
  });

  it("fails when the run did not succeed", async () => {
    mockApify([
      ...actorRoutes,
      [/^POST/, { body: { data: { id: "R1" } } }],
      [
        /actor-runs\/R1/,
        { body: { data: { id: "R1", status: "FAILED", defaultDatasetId: "D1" } } },
      ],
    ]);
    await assert.rejects(
      async () => await run({ resource: "actor", operation: "runAndGetDataset", actorId: "a~b" }),
      /did not finish with status SUCCEEDED. Run status: FAILED/,
    );
  });

  it("fails when the run has no dataset", async () => {
    mockApify([
      ...actorRoutes,
      [/^POST/, { body: { data: { id: "R1" } } }],
      [/actor-runs\/R1/, { body: { data: { id: "R1", status: "SUCCEEDED" } } }],
    ]);
    await assert.rejects(
      async () => await run({ resource: "actor", operation: "runAndGetDataset", actorId: "a~b" }),
      /did not create a dataset/,
    );
  });

  it("fails when Apify gives no run ID", async () => {
    mockApify([...actorRoutes, [/^POST/, { body: { data: {} } }]]);
    await assert.rejects(
      async () => await run({ resource: "actor", operation: "run", actorId: "a~b" }),
      /did not give the run ID/,
    );
  });

  it("runs a task, passes the build tag, and waits", async () => {
    const calls = mockApify([
      [/^POST .*\/v2\/actor-tasks\/t1\/runs/, { body: { data: { id: "R2", status: "READY" } } }],
      [`GET ${API}/v2/actor-runs/R2`, { body: { data: { id: "R2", status: "SUCCEEDED" } } }],
    ]);
    const result = await run({
      resource: "actorTask",
      operation: "run",
      actorTaskId: "t1",
      build: "latest",
      timeout: 30,
    });
    assert.deepEqual(result.data, { id: "R2", status: "SUCCEEDED" });
    assert.equal(
      calls[0]?.url,
      `${API}/v2/actor-tasks/t1/runs?timeout=30&memory=1024&waitForFinish=0&build=latest`,
    );
    assert.deepEqual(calls[0]?.body, {});
  });

  it("runs a task and gets the dataset items", async () => {
    mockApify([
      [/^POST/, { body: { data: { id: "R2" } } }],
      [
        `GET ${API}/v2/actor-runs/R2`,
        { body: { data: { id: "R2", status: "SUCCEEDED", defaultDatasetId: "D2" } } },
      ],
      [/datasets\/D2\/items/, { body: [{ a: 1 }] }],
    ]);
    const result = await run({
      resource: "actorTask",
      operation: "runAndGetDataset",
      actorTaskId: "t1",
    });
    assert.deepEqual(result.data, [{ a: 1 }]);
  });
});

describe("apify node: reads", () => {
  it("returns run data for get, abort, and get last run", async () => {
    mockApify([[/./, { body: { data: { id: "r1", status: "ABORTING" } } }]]);
    const get = await run({ resource: "actorRun", operation: "get", runId: "r1" });
    assert.deepEqual(get.data, { id: "r1", status: "ABORTING" });
    const abort = await run(
      { resource: "actorRun", operation: "abort", abortRunId: "r1", gracefully: true },
      oauthCredential,
    );
    assert.deepEqual(abort.data, { id: "r1", status: "ABORTING" });
    const last = await run({ resource: "actor", operation: "getLastRun", userActorId: "a" });
    assert.deepEqual(last.data, { id: "r1", status: "ABORTING" });
  });

  it("sends the OAuth2 access token", async () => {
    const calls = mockApify([[/./, { body: { data: {} } }]]);
    await run(
      { resource: "actorRun", operation: "get", runId: "r1", authentication: "apifyOAuth2Api" },
      oauthCredential,
    );
    assert.equal(calls[0]?.headers.authorization, "Bearer oauth-token");
  });

  it("returns the items of a list of runs", async () => {
    const calls = mockApify([
      [/./, { body: { data: { items: [{ id: "1" }, { id: "2" }], total: 2 } } }],
    ]);
    const result = await run({ resource: "actorRun", operation: "getMany", limit: 2, offset: 4 });
    assert.deepEqual(result.data, [{ id: "1" }, { id: "2" }]);
    assert.equal(calls[0]?.url, `${API}/v2/actor-runs?limit=2&offset=4&desc=true&status=SUCCEEDED`);
    const none = mockApify([[/./, { body: { data: {} } }]]);
    const empty = await run({
      resource: "actorRun",
      operation: "getManyForActor",
      userActorId: "a",
    });
    assert.deepEqual(empty.data, []);
    assert.equal(none[0]?.url, `${API}/v2/acts/a/runs?limit=50&offset=0&desc=true`);
  });

  it("returns the items of a dataset", async () => {
    const calls = mockApify([[/./, { body: [{ a: 1 }, { a: 2 }] }]]);
    const result = await run({
      resource: "dataset",
      operation: "getItems",
      datasetId: "ds",
      limit: 2,
      options: { omit: "x" },
    });
    assert.deepEqual(result.data, [{ a: 1 }, { a: 2 }]);
    assert.equal(calls[0]?.url, `${API}/v2/datasets/ds/items?offset=0&limit=2&omit=x`);
  });

  it("returns a JSON record", async () => {
    mockApify([
      [
        /./,
        {
          bytes: new TextEncoder().encode('{"a":1}'),
          headers: { "content-type": "application/json; charset=utf-8" },
        },
      ],
    ]);
    const result = await run({
      resource: "keyValueStore",
      operation: "getRecord",
      storeId: "s",
      recordKey: "k",
    });
    assert.deepEqual(result.data, {
      storeId: "s",
      recordKey: "k",
      contentType: "application/json",
      data: { a: 1 },
    });
  });

  it("returns a text record, a broken JSON record, and a record without a type", async () => {
    mockApify([
      [
        /./,
        { bytes: new TextEncoder().encode("hello"), headers: { "content-type": "text/plain" } },
      ],
    ]);
    const text = await run({
      resource: "keyValueStore",
      operation: "getRecord",
      storeId: "s",
      recordKey: "k",
    });
    assert.equal((text.data as { data: string }).data, "hello");
    mockApify([
      [
        /./,
        {
          bytes: new TextEncoder().encode("{bad"),
          headers: { "content-type": "application/json" },
        },
      ],
    ]);
    const bad = await run({
      resource: "keyValueStore",
      operation: "getRecord",
      storeId: "s",
      recordKey: "k",
    });
    assert.equal((bad.data as { data: string }).data, "{bad");
    mockApify([[/./, { bytes: new TextEncoder().encode("hi") }]]);
    const none = await run({
      resource: "keyValueStore",
      operation: "getRecord",
      storeId: "s",
      recordKey: "k",
    });
    assert.equal((none.data as { data: string }).data, Buffer.from("hi").toString("base64"));
  });

  it("returns a binary record as binary data", async () => {
    mockApify([
      [/./, { bytes: new Uint8Array([1, 2, 3]), headers: { "content-type": "image/png" } }],
    ]);
    const result = await run({
      resource: "keyValueStore",
      operation: "getRecord",
      storeId: "s",
      recordKey: "pic.png",
    });
    const data = result.data as {
      contentType: string;
      binary: { data: { data: string; mimeType: string; fileName: string } };
    };
    assert.equal(data.contentType, "image/png");
    assert.deepEqual(data.binary.data, {
      data: Buffer.from([1, 2, 3]).toString("base64"),
      mimeType: "image/png",
      fileName: "pic.png",
    });
  });

  it("gives an error for a missing record", async () => {
    mockApify([
      [
        /./,
        { status: 404, body: { error: { type: "record-not-found", message: "Record not found" } } },
      ],
    ]);
    await assert.rejects(
      async () =>
        await run({
          resource: "keyValueStore",
          operation: "getRecord",
          storeId: "s",
          recordKey: "k",
        }),
      /Record not found/,
    );
  });
});

describe("apify node: web fetch", () => {
  it("posts to the Web Fetch Actor and gives its answer as it is", async () => {
    const calls = mockApify([[/./, { body: { url: "https://example.com", markdown: "# Hi" } }]]);
    const result = await run({
      resource: "actor",
      operation: "webFetch",
      url: "https://example.com",
    });
    assert.deepEqual(result.data, { url: "https://example.com", markdown: "# Hi" });
    assert.equal(calls[0]?.url, "https://web-fetch.apify.actor/");
    assert.equal(calls[0]?.method, "POST");
    assert.equal(calls[0]?.headers.authorization, `Bearer ${TOKEN}`);
  });

  it("uses the flat error of Web Fetch", async () => {
    mockApify([[/./, { status: 422, body: { error: "The page is blocked", code: "BLOCKED" } }]]);
    await assert.rejects(
      async () =>
        await run({ resource: "actor", operation: "webFetch", url: "https://example.com" }),
      (error: unknown) => {
        assert.ok(error instanceof ApifyError);
        assert.match(error.message, /The page is blocked/);
        assert.equal(error.type, "BLOCKED");
        return true;
      },
    );
  });
});

describe("apify node: server actor", () => {
  const actor = (extra: Record<string, unknown>): [string, Answer] => [
    `GET ${API}/v2/acts/a~b`,
    { body: { data: { id: "A1", ...extra } } },
  ];
  const server = {
    actorStandby: { isEnabled: true },
    standbyUrl: "https://ada--my-actor.apify.actor",
  };

  it("sends one request to the server of the Actor", async () => {
    const calls = mockApify([
      actor(server),
      [
        /^POST https:\/\/ada--my-actor\.apify\.actor/,
        { body: { hits: [1] }, headers: { "content-type": "application/json; charset=utf-8" } },
      ],
    ]);
    const result = await run({
      resource: "actor",
      operation: "sendServerActorRequest",
      actorId: "a~b",
      endpointMethod: "POST",
      endpointPath: "/search?x=1",
      endpointQuery: '{"tag":["a","b"],"limit":10}',
      endpointBody: '{"q":"x"}',
    });
    assert.deepEqual(result.data, {
      status: 200,
      contentType: "application/json",
      body: { hits: [1] },
    });
    assert.equal(
      calls[1]?.url,
      "https://ada--my-actor.apify.actor/search?x=1&tag=a&tag=b&limit=10",
    );
    assert.equal(calls[1]?.headers.authorization, `Bearer ${TOKEN}`);
    assert.deepEqual(calls[1]?.body, { q: "x" });
  });

  it("fails for an Actor without a server interface, or with a host that is not an Actor host", async () => {
    mockApify([actor({ actorStandby: { isEnabled: false } })]);
    await assert.rejects(
      async () =>
        await run({ resource: "actor", operation: "sendServerActorRequest", actorId: "a~b" }),
      /no server interface/,
    );
    mockApify([
      actor({ actorStandby: { isEnabled: true }, standbyUrl: "https://evil.example.com" }),
    ]);
    await assert.rejects(
      async () =>
        await run({ resource: "actor", operation: "sendServerActorRequest", actorId: "a~b" }),
      /no server interface/,
    );
  });

  it("keeps the error of the Actor and warns about the charge", async () => {
    mockApify([
      actor(server),
      [/ada--my-actor/, { status: 422, body: { error: { type: "bad-input", message: "Bad q" } } }],
    ]);
    await assert.rejects(
      async () =>
        await run({ resource: "actor", operation: "sendServerActorRequest", actorId: "a~b" }),
      /Bad q. Status 422, type bad-input. The request may still have been charged./,
    );
    mockApify([actor(server), [/ada--my-actor/, { status: 504, body: "" }]]);
    await assert.rejects(
      async () =>
        await run({ resource: "actor", operation: "sendServerActorRequest", actorId: "a~b" }),
      /did not answer in time/,
    );
  });

  it("does not send the request twice, and refuses a binary answer", async () => {
    const calls = mockApify([actor(server), [/ada--my-actor/, { status: 503, body: "down" }]]);
    await assert.rejects(
      async () =>
        await run({ resource: "actor", operation: "sendServerActorRequest", actorId: "a~b" }),
      /down/,
    );
    assert.equal(calls.length, 2);
    mockApify([
      actor(server),
      [/ada--my-actor/, { bytes: new Uint8Array([1]), headers: { "content-type": "image/png" } }],
    ]);
    await assert.rejects(
      async () =>
        await run({ resource: "actor", operation: "sendServerActorRequest", actorId: "a~b" }),
      /binary response/,
    );
  });
});

describe("apify trigger", () => {
  const url = "https://zerodot.example/hooks/abc";
  const config = (overrides: Record<string, unknown> = {}) =>
    triggerConfig.parse({ actorId: "janedoe~my-actor", ...overrides });
  const payload = (eventType: string) => ({
    method: "POST",
    body: {
      userId: "u",
      eventType,
      eventData: { actorId: "A1", actorRunId: "R1" },
      resource: { id: "R1" },
    },
  });

  it("defaults to the succeeded event", () => {
    const parsed = triggerConfig.parse({});
    assert.deepEqual(parsed.eventType, ["ACTOR.RUN.SUCCEEDED"]);
    assert.equal(parsed.resource, "actor");
    assert.equal(parsed.authentication, "apifyApi");
    assert.equal(triggerConfig.safeParse({ eventType: [] }).success, false);
  });

  it("makes the condition and expands Any", () => {
    assert.deepEqual(conditionOf(config()), { actorId: "janedoe~my-actor" });
    assert.deepEqual(conditionOf(config({ resource: "task", actorTaskId: "t1" })), {
      actorTaskId: "t1",
    });
    assert.deepEqual(normalizeEventTypes(["any"]), [
      "ACTOR.RUN.SUCCEEDED",
      "ACTOR.RUN.FAILED",
      "ACTOR.RUN.TIMED_OUT",
      "ACTOR.RUN.ABORTED",
    ]);
    assert.deepEqual(normalizeEventTypes(["ACTOR.RUN.FAILED"]), ["ACTOR.RUN.FAILED"]);
    assert.throws(() => conditionOf(config({ actorId: undefined })), /needs "actorId"/);
  });

  it("makes a key that depends on the address and the events", () => {
    const base = idempotencyKey(config(), url);
    assert.match(base, /^[0-9a-f]{64}$/);
    assert.equal(idempotencyKey(config(), url), base);
    assert.notEqual(idempotencyKey(config(), "https://other"), base);
    assert.notEqual(idempotencyKey(config({ eventType: ["ACTOR.RUN.FAILED"] }), url), base);
    assert.equal(
      idempotencyKey(config({ eventType: ["ACTOR.RUN.FAILED", "ACTOR.RUN.ABORTED"] }), url),
      idempotencyKey(config({ eventType: ["ACTOR.RUN.ABORTED", "ACTOR.RUN.FAILED"] }), url),
    );
  });

  const SECRET = "s3cret";
  const signed = (event: { method: string; body: unknown }) => ({
    ...event,
    headers: { "X-Zerodot-Webhook-Secret": SECRET },
  });

  it("accepts a listed event and gives the body as the input", () => {
    const verdict = checkApifyEvent(config(), signed(payload("ACTOR.RUN.SUCCEEDED")), SECRET);
    assert.ok(verdict.verdict === "accept");
    assert.deepEqual((verdict.input as { eventData: unknown }).eventData, {
      actorId: "A1",
      actorRunId: "R1",
    });
  });

  it("ignores an event that the config does not list, and any request that is not a POST", () => {
    const failed = signed(payload("ACTOR.RUN.FAILED"));
    assert.equal(checkApifyEvent(config(), failed, SECRET).verdict, "ignore");
    assert.equal(checkApifyEvent(config({ eventType: ["any"] }), failed, SECRET).verdict, "accept");
    assert.equal(
      checkApifyEvent(config(), { method: "GET", body: null }, SECRET).verdict,
      "ignore",
    );
  });

  it("ignores a body without an event type", () => {
    const request = signed({ method: "POST", body: { hello: 1 } });
    assert.equal(checkApifyEvent(config(), request, SECRET).verdict, "ignore");
  });

  it("refuses a request with a wrong or missing secret", () => {
    const good = payload("ACTOR.RUN.SUCCEEDED");
    assert.deepEqual(checkApifyEvent(config(), good, SECRET), {
      verdict: "forbidden",
      status: 401,
    });
    const wrong = { ...good, headers: { "x-zerodot-webhook-secret": "nope" } };
    assert.equal(checkApifyEvent(config(), wrong, SECRET).verdict, "forbidden");
    assert.equal(checkApifyEvent(config(), signed(good), null).verdict, "forbidden");
  });

  it("answers a request through the node", async () => {
    const trigger = def("trigger.apify");
    const verdict = await trigger.webhook?.receive({
      config: { actorId: "a", eventType: ["ACTOR.RUN.SUCCEEDED"] },
      credential,
      url,
      state: { webhookId: "h", secret: SECRET },
      request: {
        method: "POST",
        headers: { "x-zerodot-webhook-secret": SECRET },
        query: {},
        body: payload("ACTOR.RUN.SUCCEEDED").body,
      },
    } as never);
    assert.equal(verdict?.verdict, "accept");
  });

  it("registers a webhook on activation and removes it on deactivation", async () => {
    const trigger = def("trigger.apify");
    const webhook = trigger.webhook;
    assert.ok(webhook?.activate && webhook.deactivate);
    const calls = mockApify([
      [
        `GET ${API}/v2/webhooks?limit=1000&offset=0`,
        {
          body: {
            data: {
              items: [
                { id: "old", requestUrl: url },
                { id: "keep", requestUrl: "https://other" },
              ],
            },
          },
        },
      ],
      [`DELETE ${API}/v2/webhooks/old`, { body: {} }],
      [`POST ${API}/v2/webhooks`, { body: { data: { id: "hook1" } } }],
    ]);
    const context = {
      config: { resource: "task", actorTaskId: "t1", eventType: ["any"] },
      credential,
      url,
      state: null,
      signal,
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
    };
    const state = await webhook.activate(context as never);
    const secret = (state as { secret: string }).secret;
    assert.match(secret, /^[0-9a-f]{64}$/);
    assert.deepEqual(state, { webhookId: "hook1", secret });
    assert.deepEqual(
      calls.map((call) => `${call.method} ${call.url}`),
      [
        `GET ${API}/v2/webhooks?limit=1000&offset=0`,
        `DELETE ${API}/v2/webhooks/old`,
        `POST ${API}/v2/webhooks`,
      ],
    );
    assert.deepEqual(calls[2]?.body, {
      eventTypes: [
        "ACTOR.RUN.SUCCEEDED",
        "ACTOR.RUN.FAILED",
        "ACTOR.RUN.TIMED_OUT",
        "ACTOR.RUN.ABORTED",
      ],
      requestUrl: url,
      condition: { actorTaskId: "t1" },
      idempotencyKey: idempotencyKey(triggerConfig.parse(context.config), url),
      headersTemplate: JSON.stringify({ "x-zerodot-webhook-secret": secret }),
    });

    const after = mockApify([
      [`DELETE ${API}/v2/webhooks/hook1`, { status: 404, body: { error: { message: "gone" } } }],
    ]);
    const result = await webhook.deactivate({ ...context, state } as never);
    assert.equal(result, null);
    assert.equal(after[0]?.method, "DELETE");
  });

  it("removes webhooks by address when no state was kept", async () => {
    const trigger = def("trigger.apify");
    const calls = mockApify([
      [/^GET/, { body: { data: { items: [{ id: "h", requestUrl: url }] } } }],
      [/^DELETE/, { body: {} }],
    ]);
    await trigger.webhook?.deactivate?.({
      config: { actorId: "a", eventType: ["any"] },
      credential: oauthCredential,
      url,
      state: null,
      signal,
    } as never);
    assert.equal(calls[1]?.url, `${API}/v2/webhooks/h`);
  });

  it("fails when Apify gives no webhook ID", async () => {
    mockApify([
      [/^GET/, { body: { data: { items: [] } } }],
      [/^POST/, { body: { data: {} } }],
    ]);
    await assert.rejects(
      async () =>
        await def("trigger.apify").webhook?.activate?.({
          config: { actorId: "a", eventType: ["any"] },
          credential,
          url,
          state: null,
          signal,
        } as never),
      /did not give the ID of the webhook/,
    );
  });
});

describe("apify safety", () => {
  it("refuses paths that can send the token to another host", () => {
    for (const path of ["\\evil.com/x", "/a/..//evil.com", "//evil.com/x", "/a\\b", "x"]) {
      assert.throws(() => urlOf({ method: "GET", path }), /path is not valid/, path);
      assert.throws(
        () => urlOf({ method: "GET", path, origin: "https://a--b.apify.actor" }),
        /path is not valid/,
        path,
      );
    }
  });

  it("does not try a run start again after a 5xx, but after a 429", async () => {
    const calls = mockApify([[/./, { status: 503 }]]);
    await sendApify(
      { token: TOKEN },
      { method: "POST", path: "/v2/acts/a/runs", retryRateLimitOnly: true },
      { signal, sleep },
    );
    assert.equal(calls.length, 1);
    const answers: Answer[] = [{ status: 429 }, { body: { data: {} } }];
    const again = mockApify([[/./, () => answers.shift() ?? {}]]);
    await sendApify(
      { token: TOKEN },
      { method: "POST", path: "/v2/acts/a/runs", retryRateLimitOnly: true },
      { signal, sleep },
    );
    assert.equal(again.length, 2);
  });

  it("stops a wait between tries when the run is aborted", async () => {
    mockApify([[/./, { status: 503 }]]);
    const controller = new AbortController();
    const pending = sendApify(
      { token: TOKEN },
      { method: "GET", path: "/v2/x" },
      { signal: controller.signal },
    );
    setTimeout(() => controller.abort(new Error("stopped")), 20);
    await assert.rejects(async () => await pending, /stopped/);
  });

  it("reads all pages of webhooks before it deletes", async () => {
    const full = Array.from({ length: 1000 }, (_, at) => ({ id: `x${at}`, requestUrl: "other" }));
    const calls = mockApify([
      [
        /offset=0$/,
        { body: { data: { items: [...full.slice(1), { id: "mine", requestUrl: "u" }] } } },
      ],
      [/offset=1000$/, { body: { data: { items: [{ id: "mine2", requestUrl: "u" }] } } }],
      [/^DELETE/, { body: {} }],
    ]);
    await def("trigger.apify").webhook?.deactivate?.({
      config: { actorId: "a", eventType: ["any"] },
      credential,
      url: "u",
      state: null,
      signal,
    } as never);
    assert.deepEqual(
      calls.map((call) => call.method),
      ["GET", "GET", "DELETE", "DELETE"],
    );
    assert.match(calls[2]?.url ?? "", /mine$/);
    assert.match(calls[3]?.url ?? "", /mine2$/);
  });
});

describe("apify load options", () => {
  const load = async (
    node: string,
    name: string,
    config: Record<string, unknown> = {},
    extra: { search?: string; cursor?: string } = {},
  ) => {
    const loader = def(node).loadOptions?.[name];
    assert.ok(loader, `loader ${name}`);
    return await loader({ config, path: [], credential, signal, ...extra });
  };

  it("has no problems in the field meta", () => {
    assert.deepEqual(loadOptionsProblems(def("apify.api")), []);
    assert.deepEqual(loadOptionsProblems(def("trigger.apify")), []);
  });

  it("lists recent Actors, newest run first, and filters by the search", async () => {
    const calls = mockApify([
      [
        /\/v2\/acts\?/,
        {
          body: {
            data: {
              total: 1500,
              count: 2,
              items: [
                {
                  id: "A1",
                  name: "web-scraper",
                  username: "apify",
                  title: "Web Scraper",
                  description: "Scrape",
                },
                { id: "A2", name: "mine", username: "ada" },
              ],
            },
          },
        },
      ],
    ]);
    const all = await load("apify.api", "actors");
    assert.equal(
      calls[0]?.url,
      `${API}/v2/acts?limit=1000&sortBy=stats.lastRunStartedAt&desc=true&offset=0`,
    );
    assert.deepEqual(all, {
      options: [
        { label: "Web Scraper (apify/web-scraper)", value: "A1", description: "Scrape" },
        { label: "ada/mine", value: "A2", description: "mine" },
      ],
      nextCursor: "2",
    });
    const found = await load("apify.api", "userActors", {}, { search: "WEB", cursor: "2" });
    assert.match(calls[1]?.url ?? "", /offset=2$/);
    assert.deepEqual((found as { options: unknown[] }).options.length, 1);
  });

  it("lists Actors of Apify Store with a server search and paging", async () => {
    const calls = mockApify([
      [
        /\/v2\/store/,
        {
          body: {
            data: {
              total: 3,
              count: 3,
              items: [{ id: "S1", name: "x", username: "u", title: "X" }],
            },
          },
        },
      ],
    ]);
    const result = await load(
      "apify.api",
      "actors",
      { actorSource: "store" },
      { search: " scraper " },
    );
    assert.equal(calls[0]?.url, `${API}/v2/store?limit=100&search=scraper&offset=0`);
    assert.deepEqual(result, {
      options: [{ label: "X (u/x)", value: "S1", description: "x" }],
      nextCursor: null,
    });
  });

  it("uses the same Actor loaders in the trigger", async () => {
    mockApify([
      [/\/v2\/acts\?/, { body: { data: { items: [{ id: "A1", name: "n", username: "u" }] } } }],
    ]);
    const result = await load("trigger.apify", "actors");
    assert.deepEqual((result as { options: { value: string }[] }).options[0]?.value, "A1");
    const calls = mockApify([
      [/./, { body: { data: { items: [{ id: "T1", name: "task", title: "My Task" }] } } }],
    ]);
    const tasks = await load("trigger.apify", "actorTasks");
    assert.equal(calls[0]?.url, `${API}/v2/actor-tasks?limit=100&offset=0`);
    assert.deepEqual(tasks, {
      options: [{ label: "My Task", value: "T1", description: "task" }],
      nextCursor: null,
    });
  });

  it("lists tasks and filters by the search", async () => {
    mockApify([
      [
        /actor-tasks/,
        {
          body: {
            data: {
              total: 101,
              count: 2,
              items: [
                { id: "T1", name: "alpha" },
                { id: "T2", name: "beta", title: "Beta" },
              ],
            },
          },
        },
      ],
    ]);
    const result = (await load("apify.api", "actorTasks", {}, { search: "bet" })) as {
      options: { label: string }[];
      nextCursor: string;
    };
    assert.deepEqual(
      result.options.map((option) => option.label),
      ["Beta"],
    );
    assert.equal(result.nextCursor, "2");
  });

  it("lists runs, newest first", async () => {
    const calls = mockApify([
      [
        /actor-runs/,
        {
          body: {
            data: {
              items: [
                { id: "R1", status: "SUCCEEDED", finishedAt: "2025-01-02T03:04:05Z" },
                { id: "R2", status: "RUNNING" },
              ],
            },
          },
        },
      ],
    ]);
    const result = (await load("apify.api", "runs")) as {
      options: { label: string; value: string }[];
    };
    assert.equal(calls[0]?.url, `${API}/v2/actor-runs?limit=100&desc=1&offset=0`);
    assert.match(result.options[0]?.label ?? "", /2025 .* - SUCCEEDED$/);
    assert.equal(result.options[1]?.label, "RUNNING");
    assert.deepEqual(
      result.options.map((option) => option.value),
      ["R1", "R2"],
    );
  });

  it("lists key-value stores", async () => {
    const calls = mockApify([
      [
        /key-value-stores/,
        { body: { data: { total: 1, count: 1, items: [{ id: "S1", name: "my-store" }] } } },
      ],
    ]);
    const result = await load("apify.api", "keyValueStores");
    assert.equal(calls[0]?.url, `${API}/v2/key-value-stores?limit=100&offset=0`);
    assert.deepEqual(result, {
      options: [{ label: "my-store", value: "S1", description: "my-store" }],
      nextCursor: null,
    });
  });

  it("lists the keys of a store, with the key cursor", async () => {
    const calls = mockApify([
      [
        /keys/,
        {
          body: {
            data: {
              isTruncated: true,
              nextExclusiveStartKey: "k2",
              items: [{ key: "k1" }, { key: "k2" }],
            },
          },
        },
      ],
    ]);
    const first = await load("apify.api", "recordKeys", { storeId: "s1" });
    assert.equal(calls[0]?.url, `${API}/v2/key-value-stores/s1/keys?limit=100`);
    assert.deepEqual(first, {
      options: [
        { label: "k1", value: "k1" },
        { label: "k2", value: "k2" },
      ],
      nextCursor: "k2",
    });
    await load("apify.api", "recordKeys", { storeId: "s1" }, { cursor: "k2" });
    assert.match(calls[1]?.url ?? "", /exclusiveStartKey=k2$/);
    assert.deepEqual(await load("apify.api", "recordKeys", {}), []);
  });
});
