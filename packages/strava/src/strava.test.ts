// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callStrava, STRAVA_CREDENTIAL, stravaAccess, stravaErrorOf } from "./api";
import { stravaConfig } from "./config";
import { stravaCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { accessToken: "strava-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: STRAVA_CREDENTIAL, data: { accessToken: "strava-secret-token" } };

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
  const definition = def("strava.api");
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

describe("strava config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      stravaConfig.safeParse({ resource: "athlete", operation: "getAll" }).success,
      false,
    );
    assert.equal(
      stravaConfig.safeParse({ resource: "activity", operation: "getAll" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["strava.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["strava.accessToken"],
    );
  });
});

describe("strava credential", () => {
  it("needs the right type and a token", () => {
    assert.throws(() => stravaAccess(null), /needs a Strava access token credential/);
    assert.throws(
      () => stravaAccess({ type: STRAVA_CREDENTIAL, data: { accessToken: " " } }),
      /no "accessToken"/,
    );
  });

  it("tests the token with the athlete endpoint", async () => {
    const calls = mockFetch([{ body: { id: 123, firstname: "A" } }]);
    await stravaCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/v3/athlete");
    assert.equal(headersOf(calls[0]).authorization, "Bearer strava-secret-token");
  });

  it("fails the test with the Strava message", async () => {
    mockFetch([{ status: 401, body: { message: "Authorization Error" } }]);
    await assert.rejects(
      Promise.resolve(stravaCredential.test?.(credential as never)),
      /Authorization Error.*did not accept the access token/,
    );
  });
});

describe("strava requests", () => {
  it("gets an activity", () => {
    const request = buildRequest(
      stravaConfig.parse({ resource: "activity", operation: "get", activityId: "123" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/activities/123" });
  });

  it("lists activities", () => {
    const request = buildRequest(
      stravaConfig.parse({ resource: "activity", operation: "getAll", page: 2, perPage: 50 }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/athlete/activities",
      query: { page: 2, per_page: 50 },
    });
  });

  it("creates an activity", () => {
    const request = buildRequest(
      stravaConfig.parse({
        resource: "activity",
        operation: "create",
        name: "Morning Run",
        sportType: "Run",
        startDateLocal: "2026-12-03T10:15:30Z",
        elapsedTime: 3600,
        description: "Easy pace",
        distance: 10000,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/activities",
      body: {
        name: "Morning Run",
        sport_type: "Run",
        start_date_local: "2026-12-03T10:15:30Z",
        elapsed_time: 3600,
        description: "Easy pace",
        distance: 10000,
      },
    });
  });

  it("creates an activity without optional fields", () => {
    const request = buildRequest(
      stravaConfig.parse({
        resource: "activity",
        operation: "create",
        name: "Morning Run",
        sportType: "Run",
        startDateLocal: "2026-12-03T10:15:30Z",
        elapsedTime: 3600,
      }),
    );
    assert.deepEqual(request.body, {
      name: "Morning Run",
      sport_type: "Run",
      start_date_local: "2026-12-03T10:15:30Z",
      elapsed_time: 3600,
    });
  });

  it("gets the athlete", () => {
    const request = buildRequest(stravaConfig.parse({ resource: "athlete", operation: "get" }));
    assert.deepEqual(request, { method: "GET", path: "/athlete" });
  });

  it("gets a club", () => {
    const request = buildRequest(
      stravaConfig.parse({ resource: "club", operation: "get", clubId: "456" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/clubs/456" });
  });

  it("lists clubs", () => {
    const request = buildRequest(
      stravaConfig.parse({ resource: "club", operation: "getAll", page: 1, perPage: 30 }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/athlete/clubs",
      query: { page: 1, per_page: 30 },
    });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      stravaConfig.parse({ resource: "club", operation: "get", clubId: "a/b" }),
    );
    assert.equal(request.path, "/clubs/a%2Fb");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(stravaConfig.parse({ resource: "activity", operation: "get" })),
      /needs "activityId"/,
    );
    assert.throws(
      () =>
        buildRequest(
          stravaConfig.parse({
            resource: "activity",
            operation: "create",
            name: "Run",
            sportType: "Run",
            startDateLocal: "2026-12-03T10:15:30Z",
          }),
        ),
      /needs "elapsedTime"/,
    );
    assert.throws(
      () => buildRequest(stravaConfig.parse({ resource: "club", operation: "get" })),
      /needs "clubId"/,
    );
  });
});

describe("strava network calls", () => {
  it("sends bearer auth and JSON body", async () => {
    const calls = mockFetch([{ body: { id: 1, name: "Morning Run" } }]);
    const result = await run({
      resource: "activity",
      operation: "create",
      name: "Morning Run",
      sportType: "Run",
      startDateLocal: "2026-12-03T10:15:30Z",
      elapsedTime: 3600,
    });
    assert.equal(calls[0]?.url, "https://www.strava.com/api/v3/activities");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer strava-secret-token");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.equal(headersOf(calls[0])["user-agent"], "zerodot");
    assert.deepEqual(bodyOf(calls[0]), {
      name: "Morning Run",
      sport_type: "Run",
      start_date_local: "2026-12-03T10:15:30Z",
      elapsed_time: 3600,
    });
    assert.deepEqual(result, { port: "out", data: { id: 1, name: "Morning Run" } });
  });

  it("runs get, getAll, athlete and club operations", async () => {
    const calls = mockFetch([
      { body: { id: 1, name: "Ride" } },
      { body: [{ id: 1 }, { id: 2 }] },
      { body: { id: 9, firstname: "A" } },
      { body: { id: 7, name: "Club" } },
      { body: [{ id: 7 }] },
    ]);

    assert.deepEqual(await run({ resource: "activity", operation: "get", activityId: "1" }), {
      port: "out",
      data: { id: 1, name: "Ride" },
    });
    assert.deepEqual(
      await run({ resource: "activity", operation: "getAll", page: 2, perPage: 10 }),
      { port: "out", data: { value: [{ id: 1 }, { id: 2 }] } },
    );
    assert.deepEqual(await run({ resource: "athlete", operation: "get" }), {
      port: "out",
      data: { id: 9, firstname: "A" },
    });
    assert.deepEqual(await run({ resource: "club", operation: "get", clubId: "7" }), {
      port: "out",
      data: { id: 7, name: "Club" },
    });
    assert.deepEqual(await run({ resource: "club", operation: "getAll", page: 1, perPage: 30 }), {
      port: "out",
      data: { value: [{ id: 7 }] },
    });

    assert.equal(urlOf(calls[0]).pathname, "/api/v3/activities/1");
    assert.equal(urlOf(calls[1]).pathname, "/api/v3/athlete/activities");
    assert.equal(urlOf(calls[1]).searchParams.get("page"), "2");
    assert.equal(urlOf(calls[1]).searchParams.get("per_page"), "10");
    assert.equal(urlOf(calls[2]).pathname, "/api/v3/athlete");
    assert.equal(urlOf(calls[3]).pathname, "/api/v3/clubs/7");
    assert.equal(urlOf(calls[4]).pathname, "/api/v3/athlete/clubs");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "activity", operation: "get", activityId: "1" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Strava error shapes and status hints", async () => {
    mockFetch([{ status: 404, body: { message: "Record Not Found" } }]);
    await assert.rejects(
      run({ resource: "activity", operation: "get", activityId: "1" }),
      /Record Not Found.*could not find the requested resource/,
    );

    mockFetch([
      {
        status: 403,
        body: { errors: [{ resource: "Application", field: "scope", code: "invalid" }] },
      },
    ]);
    await assert.rejects(
      run({ resource: "athlete", operation: "get" }),
      /Application scope invalid.*may lack the required scope/,
    );

    mockFetch([{ status: 429, body: { message: "Rate Limit Exceeded" } }]);
    await assert.rejects(run({ resource: "athlete", operation: "get" }), /rate limit reached/i);
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([{ status: 401, body: { message: "Authorization Error" } }]);
    await assert.rejects(
      callStrava(access, { method: "GET", path: "/athlete" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /strava-secret-token/);
        assert.match(message, /did not accept the access token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "athlete", operation: "get" }, null),
      /needs a Strava access token credential/,
    );
  });
});

describe("strava error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = stravaErrorOf("GET /athlete", 403, { message: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /strava-secret-token/);
    assert.equal(error.status, 403);
  });
});
