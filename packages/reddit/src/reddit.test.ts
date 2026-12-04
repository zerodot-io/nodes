// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callReddit, REDDIT_CREDENTIAL, redditAccess, redditErrorOf } from "./api";
import { redditConfig } from "./config";
import { redditCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { accessToken: "reddit-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: REDDIT_CREDENTIAL, data: { accessToken: "reddit-secret-token" } };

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

const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));
const formOf = (call: Call | undefined): URLSearchParams =>
  new URLSearchParams(String(call?.init.body));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("reddit.api");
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

describe("reddit config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(redditConfig.safeParse({ resource: "post", operation: "list" }).success, false);
    assert.equal(redditConfig.safeParse({ resource: "search", operation: "list" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["reddit.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["reddit.accessToken"],
    );
  });
});

describe("reddit credential", () => {
  it("needs the right type and a token", () => {
    assert.throws(() => redditAccess(null), /needs a Reddit access token credential/);
    assert.throws(
      () => redditAccess({ type: REDDIT_CREDENTIAL, data: { accessToken: " " } }),
      /no "accessToken"/,
    );
  });

  it("tests the token with the current user endpoint", async () => {
    const calls = mockFetch([{ body: { name: "testuser" } }]);
    await redditCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/v1/me");
    assert.equal(headersOf(calls[0]).authorization, "Bearer reddit-secret-token");
    assert.equal(headersOf(calls[0])["user-agent"], "zerodot:nodes:1.0.0 (by /u/zerodot)");
  });

  it("fails the test with the Reddit message", async () => {
    mockFetch([{ status: 401, body: { message: "Unauthorized", error: 401 } }]);
    await assert.rejects(
      Promise.resolve(redditCredential.test?.(credential as never)),
      /Unauthorized.*did not accept the access token/,
    );
  });
});

describe("reddit requests", () => {
  it("creates a text post", () => {
    const request = buildRequest(
      redditConfig.parse({
        resource: "post",
        operation: "create",
        subreddit: "test",
        title: "Hello",
        kind: "self",
        text: "Body",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/submit",
      form: {
        api_type: "json",
        sr: "test",
        title: "Hello",
        kind: "self",
        text: "Body",
      },
    });
  });

  it("creates a link post", () => {
    const request = buildRequest(
      redditConfig.parse({
        resource: "post",
        operation: "create",
        subreddit: "test",
        title: "A link",
        kind: "link",
        url: "https://example.com",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/submit",
      form: {
        api_type: "json",
        sr: "test",
        title: "A link",
        kind: "link",
        url: "https://example.com",
      },
    });
  });

  it("gets a post by id", () => {
    const request = buildRequest(
      redditConfig.parse({ resource: "post", operation: "get", postId: "abc123" }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/info",
      query: { id: "t3_abc123" },
    });
  });

  it("keeps an existing t3_ prefix", () => {
    const request = buildRequest(
      redditConfig.parse({ resource: "post", operation: "get", postId: "t3_abc123" }),
    );
    assert.deepEqual(request.query, { id: "t3_abc123" });
  });

  it("searches posts", () => {
    const request = buildRequest(
      redditConfig.parse({
        resource: "search",
        operation: "list",
        query: "zerodot",
        limit: 10,
        sort: "top",
        time: "week",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/search",
      query: {
        q: "zerodot",
        limit: 10,
        sort: "top",
        t: "week",
        type: "link",
      },
    });
  });

  it("gets a subreddit", () => {
    const request = buildRequest(
      redditConfig.parse({ resource: "subreddit", operation: "get", subreddit: "typescript" }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/r/typescript/about",
    });
  });

  it("encodes subreddit path params", () => {
    const request = buildRequest(
      redditConfig.parse({ resource: "subreddit", operation: "get", subreddit: "a/b" }),
    );
    assert.equal(request.path, "/r/a%2Fb/about");
  });

  it("gets the current user", () => {
    const request = buildRequest(redditConfig.parse({ resource: "user", operation: "getMe" }));
    assert.deepEqual(request, { method: "GET", path: "/api/v1/me" });
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () =>
        buildRequest(
          redditConfig.parse({ resource: "post", operation: "create", subreddit: "test" }),
        ),
      /needs "title"/,
    );
    assert.throws(
      () =>
        buildRequest(redditConfig.parse({ resource: "post", operation: "create", title: "Hi" })),
      /needs "subreddit"/,
    );
    assert.doesNotThrow(() =>
      buildRequest(
        redditConfig.parse({
          resource: "post",
          operation: "create",
          title: "Hi",
          subreddit: "test",
          kind: "self",
        }),
      ),
    );
    assert.throws(
      () =>
        buildRequest(
          redditConfig.parse({
            resource: "post",
            operation: "create",
            title: "Hi",
            subreddit: "test",
            kind: "link",
          }),
        ),
      /needs "url"/,
    );
    assert.throws(
      () => buildRequest(redditConfig.parse({ resource: "post", operation: "get" })),
      /needs "postId"/,
    );
    assert.throws(
      () => buildRequest(redditConfig.parse({ resource: "search", operation: "list" })),
      /needs "query"/,
    );
  });
});

describe("reddit network calls", () => {
  it("sends bearer auth and form-encoded submit body", async () => {
    const calls = mockFetch([{ body: { json: { errors: [], data: { name: "t3_new" } } } }]);
    const result = await run({
      resource: "post",
      operation: "create",
      subreddit: "test",
      title: "Hello",
      kind: "self",
      text: "Body",
    });

    assert.equal(calls[0]?.url, "https://oauth.reddit.com/api/submit");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer reddit-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/x-www-form-urlencoded");
    assert.equal(headersOf(calls[0])["user-agent"], "zerodot:nodes:1.0.0 (by /u/zerodot)");
    const form = formOf(calls[0]);
    assert.equal(form.get("api_type"), "json");
    assert.equal(form.get("sr"), "test");
    assert.equal(form.get("title"), "Hello");
    assert.equal(form.get("kind"), "self");
    assert.equal(form.get("text"), "Body");
    assert.deepEqual(result, {
      port: "out",
      data: { json: { errors: [], data: { name: "t3_new" } } },
    });
  });

  it("runs get, search, subreddit and user operations", async () => {
    const calls = mockFetch([
      { body: { kind: "Listing", data: { children: [] } } },
      { body: { kind: "Listing", data: { children: [{ kind: "t3", data: { id: "1" } }] } } },
      { body: { kind: "t5", data: { display_name: "typescript" } } },
      { body: { name: "me", id: "u1" } },
    ]);

    assert.deepEqual(await run({ resource: "post", operation: "get", postId: "abc123" }), {
      port: "out",
      data: { kind: "Listing", data: { children: [] } },
    });
    assert.deepEqual(
      await run({
        resource: "search",
        operation: "list",
        query: "hello",
        limit: 25,
        sort: "relevance",
        time: "all",
      }),
      {
        port: "out",
        data: { kind: "Listing", data: { children: [{ kind: "t3", data: { id: "1" } }] } },
      },
    );
    assert.deepEqual(
      await run({ resource: "subreddit", operation: "get", subreddit: "typescript" }),
      {
        port: "out",
        data: { kind: "t5", data: { display_name: "typescript" } },
      },
    );
    assert.deepEqual(await run({ resource: "user", operation: "getMe" }), {
      port: "out",
      data: { name: "me", id: "u1" },
    });

    assert.equal(urlOf(calls[0]).pathname, "/api/info");
    assert.equal(urlOf(calls[0]).searchParams.get("id"), "t3_abc123");
    assert.equal(urlOf(calls[1]).pathname, "/search");
    assert.equal(urlOf(calls[1]).searchParams.get("q"), "hello");
    assert.equal(urlOf(calls[1]).searchParams.get("type"), "link");
    assert.equal(urlOf(calls[2]).pathname, "/r/typescript/about");
    assert.equal(urlOf(calls[3]).pathname, "/api/v1/me");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "user", operation: "getMe" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("fails a 200 create answer that lists errors", async () => {
    mockFetch([
      { body: { json: { errors: [["SUBREDDIT_NOEXIST", "that subreddit doesn't exist", "sr"]] } } },
    ]);
    await assert.rejects(
      run({ resource: "post", operation: "create", subreddit: "nope", title: "Hi", kind: "self" }),
      /SUBREDDIT_NOEXIST: that subreddit doesn't exist/,
    );
  });

  it("returns a create answer with an empty error list", async () => {
    const body = { json: { errors: [], data: { id: "abc123" } } };
    mockFetch([{ body }]);
    assert.deepEqual(
      await run({
        resource: "post",
        operation: "create",
        subreddit: "t",
        title: "Hi",
        kind: "self",
      }),
      { port: "out", data: body },
    );
  });

  it("describes the get operation as a post by ID or a subreddit by name", () => {
    const shape = redditConfig.shape as unknown as Record<string, { meta(): unknown }>;
    const meta = shape.operation?.meta() as { hints?: Record<string, string> } | undefined;
    assert.equal(meta?.hints?.get, "Get one post by ID, or a subreddit by name");
  });

  it("maps Reddit error shapes and status hints", async () => {
    mockFetch([{ status: 400, body: { message: "Bad Request", error: 400 } }]);
    await assert.rejects(run({ resource: "search", operation: "list", query: "x" }), /Bad Request/);

    mockFetch([{ status: 403, body: { message: "Forbidden", error: 403 } }]);
    await assert.rejects(
      run({ resource: "user", operation: "getMe" }),
      /Forbidden.*may lack the required scope/,
    );

    mockFetch([{ status: 429, body: { message: "Too Many Requests", error: 429 } }]);
    await assert.rejects(
      run({ resource: "search", operation: "list", query: "x" }),
      /rate limit reached/i,
    );
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([{ status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(
      callReddit(access, { method: "GET", path: "/api/v1/me" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /reddit-secret-token/);
        assert.match(message, /did not accept the access token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "user", operation: "getMe" }, null),
      /needs a Reddit access token credential/,
    );
  });
});

describe("reddit error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = redditErrorOf("GET /api/v1/me", 403, { message: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /reddit-secret-token/);
    assert.equal(error.status, 403);
  });
});
