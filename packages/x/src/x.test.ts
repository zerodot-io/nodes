// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callX, X_CREDENTIAL, xAccess, xErrorOf } from "./api";
import { xConfig } from "./config";
import { xCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { bearerToken: "x-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: X_CREDENTIAL, data: { bearerToken: "x-secret-token" } };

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
  const definition = def("x.api");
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

describe("x config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(xConfig.safeParse({ resource: "post", operation: "recent" }).success, false);
    assert.equal(xConfig.safeParse({ resource: "search", operation: "recent" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["x.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["x.bearerToken"],
    );
  });
});

describe("x credential", () => {
  it("needs the right type and a token", () => {
    assert.throws(() => xAccess(null), /needs an X bearer token credential/);
    assert.throws(
      () => xAccess({ type: X_CREDENTIAL, data: { bearerToken: " " } }),
      /no "bearerToken"/,
    );
  });

  it("tests the token with a public user lookup", async () => {
    const calls = mockFetch([{ body: { data: { id: "783214", name: "X", username: "X" } } }]);
    await xCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/2/users/by/username/X");
    assert.equal(headersOf(calls[0]).authorization, "Bearer x-secret-token");
  });

  it("fails the test with the X message", async () => {
    mockFetch([{ status: 401, body: { title: "Unauthorized", detail: "Unauthorized" } }]);
    await assert.rejects(
      Promise.resolve(xCredential.test?.(credential as never)),
      /Unauthorized.*did not accept the bearer token/,
    );
  });
});

describe("x requests", () => {
  it("creates a post", () => {
    const request = buildRequest(
      xConfig.parse({ resource: "post", operation: "create", text: "Hello X" }),
    );
    assert.deepEqual(request, { method: "POST", path: "/2/tweets", body: { text: "Hello X" } });
  });

  it("gets a post", () => {
    const request = buildRequest(
      xConfig.parse({ resource: "post", operation: "get", postId: "123" }),
    );
    assert.equal(request.method, "GET");
    assert.equal(request.path, "/2/tweets/123");
    assert.equal(request.query?.["tweet.fields"], "created_at,author_id,public_metrics,text");
  });

  it("deletes a post", () => {
    const request = buildRequest(
      xConfig.parse({ resource: "post", operation: "delete", postId: "123" }),
    );
    assert.deepEqual(request, { method: "DELETE", path: "/2/tweets/123" });
  });

  it("gets a user by username", () => {
    const request = buildRequest(
      xConfig.parse({ resource: "user", operation: "getByUsername", username: "XDevelopers" }),
    );
    assert.equal(request.method, "GET");
    assert.equal(request.path, "/2/users/by/username/XDevelopers");
    assert.match(String(request.query?.["user.fields"]), /public_metrics/);
  });

  it("gets the current user", () => {
    const request = buildRequest(xConfig.parse({ resource: "user", operation: "getMe" }));
    assert.equal(request.method, "GET");
    assert.equal(request.path, "/2/users/me");
    assert.match(String(request.query?.["user.fields"]), /profile_image_url/);
  });

  it("searches recent posts", () => {
    const request = buildRequest(
      xConfig.parse({
        resource: "search",
        operation: "recent",
        query: "from:XDevelopers",
        maxResults: 10,
        nextToken: "abc",
      }),
    );
    assert.equal(request.method, "GET");
    assert.equal(request.path, "/2/tweets/search/recent");
    assert.deepEqual(request.query, {
      query: "from:XDevelopers",
      max_results: 10,
      next_token: "abc",
      "tweet.fields": "created_at,author_id,public_metrics,text",
    });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      xConfig.parse({ resource: "user", operation: "getByUsername", username: "a/b" }),
    );
    assert.equal(request.path, "/2/users/by/username/a%2Fb");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(xConfig.parse({ resource: "post", operation: "create" })),
      /needs "text"/,
    );
    assert.throws(
      () => buildRequest(xConfig.parse({ resource: "search", operation: "recent" })),
      /needs "query"/,
    );
  });
});

describe("x network calls", () => {
  it("sends bearer auth and JSON body", async () => {
    const calls = mockFetch([{ body: { data: { id: "1", text: "Hello X" } } }]);
    const result = await run({ resource: "post", operation: "create", text: "Hello X" });
    assert.equal(calls[0]?.url, "https://api.x.com/2/tweets");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer x-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { text: "Hello X" });
    assert.deepEqual(result, { port: "out", data: { data: { id: "1", text: "Hello X" } } });
  });

  it("runs get, delete, user and search operations", async () => {
    const calls = mockFetch([
      { body: { data: { id: "1", text: "hi" } } },
      { body: { data: { deleted: true } } },
      { body: { data: { id: "u1", username: "x" } } },
      { body: { data: { id: "u2", username: "me" } } },
      { body: { data: [{ id: "p1" }], meta: { result_count: 1 } } },
    ]);

    assert.deepEqual(await run({ resource: "post", operation: "get", postId: "1" }), {
      port: "out",
      data: { data: { id: "1", text: "hi" } },
    });
    assert.deepEqual(await run({ resource: "post", operation: "delete", postId: "1" }), {
      port: "out",
      data: { data: { deleted: true } },
    });
    assert.deepEqual(await run({ resource: "user", operation: "getByUsername", username: "x" }), {
      port: "out",
      data: { data: { id: "u1", username: "x" } },
    });
    assert.deepEqual(await run({ resource: "user", operation: "getMe" }), {
      port: "out",
      data: { data: { id: "u2", username: "me" } },
    });
    assert.deepEqual(
      await run({ resource: "search", operation: "recent", query: "hello", maxResults: 10 }),
      { port: "out", data: { data: [{ id: "p1" }], meta: { result_count: 1 } } },
    );

    assert.equal(urlOf(calls[0]).pathname, "/2/tweets/1");
    assert.equal(calls[1]?.init.method, "DELETE");
    assert.equal(urlOf(calls[2]).pathname, "/2/users/by/username/x");
    assert.equal(urlOf(calls[3]).pathname, "/2/users/me");
    assert.equal(urlOf(calls[4]).searchParams.get("query"), "hello");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "post", operation: "delete", postId: "1" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps X error shapes and status hints", async () => {
    mockFetch([{ status: 400, body: { errors: [{ message: "Bad query" }] } }]);
    await assert.rejects(run({ resource: "search", operation: "recent", query: "x" }), /Bad query/);

    mockFetch([{ status: 403, body: { title: "Forbidden", detail: "User-context required" } }]);
    await assert.rejects(
      run({ resource: "user", operation: "getMe" }),
      /User-context required.*may require a user-context token/,
    );

    mockFetch([{ status: 429, body: { title: "Too Many Requests" } }]);
    await assert.rejects(
      run({ resource: "search", operation: "recent", query: "x" }),
      /rate limit reached/i,
    );
  });

  it("never leaks the bearer token in errors", async () => {
    mockFetch([{ status: 401, body: { detail: "Unauthorized" } }]);
    await assert.rejects(
      callX(access, { method: "GET", path: "/2/users/me" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /x-secret-token/);
        assert.match(message, /did not accept the bearer token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "user", operation: "getMe" }, null),
      /needs an X bearer token credential/,
    );
  });
});

describe("x error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = xErrorOf("GET /2/users/me", 403, { detail: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /x-secret-token/);
    assert.equal(error.status, 403);
  });
});
