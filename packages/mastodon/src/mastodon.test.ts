// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callMastodon, mastodonAccess, mastodonErrorOf } from "./api";
import { mastodonConfig } from "./config";
import { mastodonCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { instanceUrl: "https://mastodon.social", accessToken: "tok_secret" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: "mastodon.accessToken",
  data: { instanceUrl: "https://mastodon.social", accessToken: "tok_secret" },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number };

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
  const definition = def("mastodon.api");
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

const build = (config: Record<string, unknown>) => buildRequest(mastodonConfig.parse(config));

afterEach(() => mock.restoreAll());

describe("mastodon config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      mastodonConfig.safeParse({ resource: "status", operation: "home" }).success,
      false,
    );
    assert.equal(
      mastodonConfig.safeParse({ resource: "timeline", operation: "create" }).success,
      false,
    );
    assert.equal(
      mastodonConfig.safeParse({ resource: "status", operation: "create" }).success,
      true,
    );
  });

  it("has the node, the credential, and the expected metadata", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["mastodon.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["mastodon.accessToken"],
    );
  });
});

describe("mastodon credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => mastodonAccess(null), /needs a Mastodon credential/);
    assert.throws(
      () =>
        mastodonAccess({
          type: "mastodon.accessToken",
          data: { instanceUrl: "https://mastodon.social", accessToken: " " },
        }),
      /no "accessToken"/,
    );
    assert.throws(
      () =>
        mastodonAccess({
          type: "mastodon.accessToken",
          data: { instanceUrl: "ftp://bad", accessToken: "tok" },
        }),
      /must start with http/,
    );
  });

  it("normalizes the instance URL", () => {
    assert.equal(
      mastodonAccess({
        type: "mastodon.accessToken",
        data: { instanceUrl: "https://mastodon.social/", accessToken: "tok" },
      }).instanceUrl,
      "https://mastodon.social",
    );
  });

  it("tests the token with verify_credentials", async () => {
    const calls = mockFetch([{ body: { id: "1", acct: "me" } }]);
    await mastodonCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/v1/accounts/verify_credentials");
    assert.equal(headersOf(calls[0]).authorization, "Bearer tok_secret");
  });

  it("fails the test with the Mastodon message and 401 hint", async () => {
    mockFetch([{ status: 401, body: { error: "The access token is invalid" } }]);
    await assert.rejects(
      Promise.resolve(mastodonCredential.test?.(credential as never)),
      /The access token is invalid.*Check the access token/,
    );
  });

  it("never shows the token in an error", () => {
    const error = mastodonErrorOf("GET /api/v1/accounts/verify_credentials", 403, {
      error: "Forbidden",
    });
    assert.doesNotMatch(error.message, /tok_secret/);
    assert.equal(error.status, 403);
  });
});

describe("mastodon requests", () => {
  it("builds status create", () => {
    const { call } = build({
      resource: "status",
      operation: "create",
      text: "Hello world",
      visibility: "unlisted",
      spoilerText: "cw",
      inReplyToId: "123",
      language: "en",
      sensitive: true,
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/api/v1/statuses");
    assert.deepEqual(call.body, {
      status: "Hello world",
      visibility: "unlisted",
      spoiler_text: "cw",
      in_reply_to_id: "123",
      language: "en",
      sensitive: true,
    });
  });

  it("omits empty optional status fields", () => {
    const { call } = build({
      resource: "status",
      operation: "create",
      text: "Hello",
      visibility: "public",
      spoilerText: " ",
      inReplyToId: "",
      language: "",
      sensitive: false,
    });
    assert.deepEqual(call.body, { status: "Hello", visibility: "public" });
  });

  it("builds status read/delete/interaction operations", () => {
    assert.deepEqual(build({ resource: "status", operation: "get", statusId: "42" }).call, {
      method: "GET",
      path: "/api/v1/statuses/42",
    });
    assert.deepEqual(build({ resource: "status", operation: "delete", statusId: "42" }).call, {
      method: "DELETE",
      path: "/api/v1/statuses/42",
    });
    assert.deepEqual(build({ resource: "status", operation: "favourite", statusId: "42" }).call, {
      method: "POST",
      path: "/api/v1/statuses/42/favourite",
    });
    assert.deepEqual(build({ resource: "status", operation: "boost", statusId: "42" }).call, {
      method: "POST",
      path: "/api/v1/statuses/42/reblog",
    });
    assert.deepEqual(build({ resource: "status", operation: "unboost", statusId: "42" }).call, {
      method: "POST",
      path: "/api/v1/statuses/42/unreblog",
    });
  });

  it("builds timeline operations", () => {
    assert.deepEqual(build({ resource: "timeline", operation: "home", limit: 10 }).call, {
      method: "GET",
      path: "/api/v1/timelines/home",
      query: { limit: 10 },
    });
    assert.deepEqual(
      build({
        resource: "timeline",
        operation: "public",
        limit: 5,
        local: true,
        onlyMedia: true,
      }).call,
      {
        method: "GET",
        path: "/api/v1/timelines/public",
        query: { limit: 5, local: true, only_media: true },
      },
    );
  });

  it("builds account operations", () => {
    assert.deepEqual(build({ resource: "account", operation: "verify" }).call, {
      method: "GET",
      path: "/api/v1/accounts/verify_credentials",
    });
    assert.deepEqual(build({ resource: "account", operation: "get", accountId: "7" }).call, {
      method: "GET",
      path: "/api/v1/accounts/7",
    });
    assert.deepEqual(
      build({ resource: "account", operation: "search", q: "alice", limit: 5, resolve: true }).call,
      {
        method: "GET",
        path: "/api/v1/accounts/search",
        query: { q: "alice", limit: 5, resolve: true },
      },
    );
  });

  it("builds search query", () => {
    assert.deepEqual(
      build({
        resource: "search",
        operation: "query",
        q: "mastodon",
        type: "hashtags",
        limit: 15,
        resolve: true,
      }).call,
      {
        method: "GET",
        path: "/api/v2/search",
        query: { q: "mastodon", type: "hashtags", limit: 15, resolve: true },
      },
    );
  });

  it("encodes IDs in paths and rejects missing required fields", () => {
    assert.equal(
      build({ resource: "status", operation: "get", statusId: "a/b" }).call.path,
      "/api/v1/statuses/a%2Fb",
    );
    assert.throws(
      () => build({ resource: "status", operation: "create", text: " " }),
      /needs "text"/,
    );
    assert.throws(() => build({ resource: "status", operation: "get" }), /needs "statusId"/);
    assert.throws(() => build({ resource: "account", operation: "get" }), /needs "accountId"/);
    assert.throws(() => build({ resource: "account", operation: "search", q: "" }), /needs "q"/);
    assert.throws(() => build({ resource: "search", operation: "query" }), /needs "q"/);
  });
});

describe("mastodon network calls", () => {
  it("sends bearer auth, JSON body, and trimmed instance URL", async () => {
    const calls = mockFetch([{ body: { id: "1" } }]);
    await callMastodon(
      { instanceUrl: "https://example.social", accessToken: "tok" },
      { method: "POST", path: "/api/v1/statuses", body: { status: "hi" } },
      options,
    );
    assert.equal(calls[0]?.url, "https://example.social/api/v1/statuses");
    assert.equal(headersOf(calls[0]).authorization, "Bearer tok");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { status: "hi" });
  });

  it("wraps array responses in value", async () => {
    mockFetch([{ body: [{ id: "1" }, { id: "2" }] }]);
    const result = await callMastodon(
      access,
      { method: "GET", path: "/api/v1/timelines/home", query: { limit: 2 } },
      options,
    );
    assert.deepEqual(result, { value: [{ id: "1" }, { id: "2" }] });
  });

  it("unwraps array responses in node run", async () => {
    mockFetch([{ body: [{ id: "1" }] }]);
    const result = await run({ resource: "timeline", operation: "home", limit: 1 });
    assert.deepEqual(result, { port: "out", data: [{ id: "1" }] });
  });

  it("returns success for empty responses", async () => {
    mockFetch([{ status: 200, body: {} }]);
    const result = await run({ resource: "status", operation: "delete", statusId: "1" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("runs all supported operations", async () => {
    const cases: Array<{ config: Record<string, unknown>; path: string; method: string }> = [
      {
        config: { resource: "status", operation: "create", text: "hi", visibility: "public" },
        path: "/api/v1/statuses",
        method: "POST",
      },
      {
        config: { resource: "status", operation: "get", statusId: "1" },
        path: "/api/v1/statuses/1",
        method: "GET",
      },
      {
        config: { resource: "status", operation: "delete", statusId: "1" },
        path: "/api/v1/statuses/1",
        method: "DELETE",
      },
      {
        config: { resource: "status", operation: "favourite", statusId: "1" },
        path: "/api/v1/statuses/1/favourite",
        method: "POST",
      },
      {
        config: { resource: "status", operation: "boost", statusId: "1" },
        path: "/api/v1/statuses/1/reblog",
        method: "POST",
      },
      {
        config: { resource: "status", operation: "unboost", statusId: "1" },
        path: "/api/v1/statuses/1/unreblog",
        method: "POST",
      },
      {
        config: { resource: "timeline", operation: "home" },
        path: "/api/v1/timelines/home",
        method: "GET",
      },
      {
        config: { resource: "timeline", operation: "public" },
        path: "/api/v1/timelines/public",
        method: "GET",
      },
      {
        config: { resource: "account", operation: "verify" },
        path: "/api/v1/accounts/verify_credentials",
        method: "GET",
      },
      {
        config: { resource: "account", operation: "get", accountId: "2" },
        path: "/api/v1/accounts/2",
        method: "GET",
      },
      {
        config: { resource: "account", operation: "search", q: "alice" },
        path: "/api/v1/accounts/search",
        method: "GET",
      },
      {
        config: { resource: "search", operation: "query", q: "hello" },
        path: "/api/v2/search",
        method: "GET",
      },
    ];

    for (const entry of cases) {
      mock.restoreAll();
      const calls = mockFetch([{ body: { ok: true } }]);
      const result = await run(entry.config);
      assert.deepEqual(result, { port: "out", data: { ok: true } });
      assert.equal(urlOf(calls[0]).pathname, entry.path);
      assert.equal(calls[0]?.init.method, entry.method);
    }
  });

  it("fails with Mastodon message and 401 hint", async () => {
    mockFetch([{ status: 401, body: { error: "The access token is invalid" } }]);
    await assert.rejects(
      run({ resource: "account", operation: "verify" }),
      /The access token is invalid.*Check the access token/,
    );
  });

  it("fails without a credential of the right type", async () => {
    await assert.rejects(
      run({ resource: "account", operation: "verify" }, null),
      /needs a Mastodon credential/,
    );
  });

  it("does not leak the access token in errors", async () => {
    mockFetch([{ status: 500, body: { error: "Boom" } }]);
    await assert.rejects(run({ resource: "timeline", operation: "home" }), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.doesNotMatch(error.message, /tok_secret/);
      assert.match(error.message, /Boom/);
      return true;
    });
  });
});
