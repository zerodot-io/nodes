// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  BLUESKY_CREDENTIAL,
  blueskyCredentialData,
  blueskyErrorMessage,
  createSession,
  parseAtUri,
} from "./api";
import { blueskyConfig } from "./config";
import { blueskyCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };

type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: BLUESKY_CREDENTIAL,
  data: {
    identifier: "alice.bsky.social",
    appPassword: "app-pass-secret",
    service: "https://bsky.social",
  },
};

const sessionResponse = {
  accessJwt: "jwt-token-123",
  refreshJwt: "refresh-123",
  did: "did:plc:alice123",
  handle: "alice.bsky.social",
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
    return new Response(answer.body === null ? null : JSON.stringify(answer.body ?? {}), {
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
  const definition = def("bluesky.api");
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

const build = (config: Record<string, unknown>, did = "did:plc:alice123") =>
  buildRequest(blueskyConfig.parse(config), did);

afterEach(() => mock.restoreAll());

describe("bluesky package", () => {
  it("exports the node and the credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["bluesky.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      [BLUESKY_CREDENTIAL],
    );
  });
});

describe("bluesky config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(blueskyConfig.safeParse({ resource: "post", operation: "posts" }).success, false);
    assert.equal(
      blueskyConfig.safeParse({ resource: "search", operation: "posts", q: "hello" }).success,
      true,
    );
  });

  it("requires reply uri and cid together", () => {
    const base = { resource: "post", operation: "create", text: "hi" };
    assert.equal(blueskyConfig.safeParse({ ...base, replyToUri: "at://x/y/z" }).success, false);
    assert.equal(blueskyConfig.safeParse({ ...base, replyToCid: "cid" }).success, false);
    assert.equal(
      blueskyConfig.safeParse({ ...base, replyToUri: "at://x/y/z", replyToCid: "cid" }).success,
      true,
    );
  });
});

describe("bluesky credential and session", () => {
  it("reads credential data and normalizes service", () => {
    const data = blueskyCredentialData(credential);
    assert.deepEqual(data, {
      service: "https://bsky.social",
      identifier: "alice.bsky.social",
      appPassword: "app-pass-secret",
    });
  });

  it("rejects missing or wrong credential", () => {
    assert.throws(() => blueskyCredentialData(null), /needs a Bluesky credential/);
    assert.throws(
      () =>
        blueskyCredentialData({
          type: BLUESKY_CREDENTIAL,
          data: { identifier: "a", appPassword: " " },
        }),
      /no "appPassword"/,
    );
  });

  it("tests the credential by creating a session", async () => {
    const calls = mockFetch([{ body: sessionResponse }]);
    await blueskyCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/xrpc/com.atproto.server.createSession");
    assert.deepEqual(bodyOf(calls[0]), {
      identifier: "alice.bsky.social",
      password: "app-pass-secret",
    });
  });

  it("fails credential test without leaking the app password", async () => {
    mockFetch([
      {
        status: 401,
        body: { error: "AuthenticationRequired", message: "Invalid identifier or password" },
      },
    ]);
    await assert.rejects(
      Promise.resolve(blueskyCredential.test?.(credential as never)),
      (error: Error) => {
        assert.match(error.message, /Invalid identifier or password/);
        assert.doesNotMatch(error.message, /app-pass-secret/);
        return true;
      },
    );
  });

  it("creates a session and returns accessJwt/did/handle", async () => {
    mockFetch([{ body: sessionResponse }]);
    const session = await createSession(
      {
        service: "https://bsky.social",
        identifier: "alice.bsky.social",
        appPassword: "app-pass-secret",
      },
      options,
    );
    assert.deepEqual(session, {
      accessJwt: "jwt-token-123",
      did: "did:plc:alice123",
      handle: "alice.bsky.social",
    });
  });
});

describe("bluesky requests", () => {
  it("builds post.create", () => {
    const call = build({
      resource: "post",
      operation: "create",
      text: "Hello Bluesky",
      langs: "en, pt",
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/xrpc/com.atproto.repo.createRecord");
    const body = call.body as Record<string, unknown>;
    assert.equal(body.repo, "did:plc:alice123");
    assert.equal(body.collection, "app.bsky.feed.post");
    const record = body.record as Record<string, unknown>;
    assert.equal(record.$type, "app.bsky.feed.post");
    assert.equal(record.text, "Hello Bluesky");
    assert.deepEqual(record.langs, ["en", "pt"]);
    assert.equal(typeof record.createdAt, "string");
  });

  it("builds post.create with reply, defaulting root to parent", () => {
    const call = build({
      resource: "post",
      operation: "create",
      text: "reply",
      replyToUri: "at://did:plc:parent/app.bsky.feed.post/abc",
      replyToCid: "cid-parent",
    });
    const record = (call.body as Record<string, unknown>).record as Record<string, unknown>;
    assert.deepEqual(record.reply, {
      root: { uri: "at://did:plc:parent/app.bsky.feed.post/abc", cid: "cid-parent" },
      parent: { uri: "at://did:plc:parent/app.bsky.feed.post/abc", cid: "cid-parent" },
    });
  });

  it("builds post.create with explicit reply root", () => {
    const call = build({
      resource: "post",
      operation: "create",
      text: "reply",
      replyToUri: "at://did:plc:parent/app.bsky.feed.post/parent",
      replyToCid: "cid-parent",
      replyRootUri: "at://did:plc:root/app.bsky.feed.post/root",
      replyRootCid: "cid-root",
    });
    const record = (call.body as Record<string, unknown>).record as Record<string, unknown>;
    assert.deepEqual(record.reply, {
      root: { uri: "at://did:plc:root/app.bsky.feed.post/root", cid: "cid-root" },
      parent: { uri: "at://did:plc:parent/app.bsky.feed.post/parent", cid: "cid-parent" },
    });
  });

  it("builds post.get", () => {
    const call = build({
      resource: "post",
      operation: "get",
      uri: "at://did:plc:alice123/app.bsky.feed.post/abc",
    });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/xrpc/app.bsky.feed.getPosts");
    assert.deepEqual(call.query, { uris: ["at://did:plc:alice123/app.bsky.feed.post/abc"] });
  });

  it("builds post.delete", () => {
    const call = build({
      resource: "post",
      operation: "delete",
      uri: "at://did:plc:alice123/app.bsky.feed.post/3kabc",
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/xrpc/com.atproto.repo.deleteRecord");
    assert.deepEqual(call.body, {
      repo: "did:plc:alice123",
      collection: "app.bsky.feed.post",
      rkey: "3kabc",
    });
  });

  it("rejects delete for non-post collection", () => {
    assert.throws(
      () =>
        build({
          resource: "post",
          operation: "delete",
          uri: "at://did:plc:alice123/app.bsky.feed.like/3kabc",
        }),
      /app\.bsky\.feed\.post/,
    );
  });

  it("builds post.list", () => {
    const call = build({
      resource: "post",
      operation: "list",
      actor: "alice.bsky.social",
      limit: 10,
      cursor: "cur",
    });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/xrpc/app.bsky.feed.getAuthorFeed");
    assert.deepEqual(call.query, { actor: "alice.bsky.social", limit: "10", cursor: "cur" });
  });

  it("builds profile.get", () => {
    const call = build({ resource: "profile", operation: "get", actor: "bob.bsky.social" });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/xrpc/app.bsky.actor.getProfile");
    assert.deepEqual(call.query, { actor: "bob.bsky.social" });
  });

  it("builds search.posts", () => {
    const call = build({ resource: "search", operation: "posts", q: "atproto", limit: 25 });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/xrpc/app.bsky.feed.searchPosts");
    assert.deepEqual(call.query, { q: "atproto", limit: "25", cursor: undefined });
  });

  it("builds timeline.get", () => {
    const call = build({ resource: "timeline", operation: "get", limit: 50, cursor: "next" });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/xrpc/app.bsky.feed.getTimeline");
    assert.deepEqual(call.query, { limit: "50", cursor: "next" });
  });
});

describe("bluesky api helpers", () => {
  it("parses at uris", () => {
    assert.deepEqual(parseAtUri("at://did:plc:abc/app.bsky.feed.post/rkey123"), {
      repo: "did:plc:abc",
      collection: "app.bsky.feed.post",
      rkey: "rkey123",
    });
    assert.throws(() => parseAtUri("bad-uri"), /at:\/\/did\/collection\/rkey/);
  });

  it("maps error statuses with hints and no secrets", () => {
    const err = blueskyErrorMessage(401, { message: "Bad token" });
    assert.match(err, /401/);
    assert.match(err, /Check the identifier and app password/);
    assert.doesNotMatch(err, /app-pass-secret/);
  });
});

describe("bluesky node run", () => {
  it("creates a session then performs the request", async () => {
    const calls = mockFetch([
      { body: sessionResponse },
      { body: { uri: "at://did:plc:alice123/app.bsky.feed.post/1", cid: "cid1" } },
    ]);
    const result = await run({ resource: "post", operation: "create", text: "hello" });
    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[0]).pathname, "/xrpc/com.atproto.server.createSession");
    assert.equal(urlOf(calls[1]).pathname, "/xrpc/com.atproto.repo.createRecord");
    assert.equal(headersOf(calls[1]).authorization, "Bearer jwt-token-123");
    assert.deepEqual(result, {
      port: "out",
      data: { uri: "at://did:plc:alice123/app.bsky.feed.post/1", cid: "cid1" },
    });
  });

  it("returns {success:true} for empty delete response", async () => {
    mockFetch([{ body: sessionResponse }, { body: null, status: 200 }]);
    // simulate empty body with 200 by returning empty object? callBluesky parses empty as null
    mock.restoreAll();
    const calls: Call[] = [];
    mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      if (calls.length === 1) return new Response(JSON.stringify(sessionResponse), { status: 200 });
      return new Response("", { status: 200 });
    });
    const result = await run({
      resource: "post",
      operation: "delete",
      uri: "at://did:plc:alice123/app.bsky.feed.post/3kabc",
    });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps 401/403/429 errors", async () => {
    for (const [status, pattern] of [
      [401, /Check the identifier and app password/],
      [403, /Check that the credential has access/],
      [429, /rate limit/i],
    ] as const) {
      mock.restoreAll();
      mockFetch([{ body: sessionResponse }, { status, body: { error: "Error", message: "msg" } }]);
      await assert.rejects(run({ resource: "timeline", operation: "get" }), pattern);
    }
  });

  it("does not leak app password or access jwt in errors", async () => {
    mockFetch([
      { body: sessionResponse },
      { status: 403, body: { error: "Forbidden", message: "Forbidden" } },
    ]);
    await assert.rejects(
      run({ resource: "post", operation: "get", uri: "at://did:plc:x/app.bsky.feed.post/1" }),
      (error: Error) => {
        assert.doesNotMatch(error.message, /app-pass-secret/);
        assert.doesNotMatch(error.message, /jwt-token-123/);
        return true;
      },
    );
  });
});
