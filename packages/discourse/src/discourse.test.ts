// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { DISCOURSE_CREDENTIAL, discourseAccess, discourseErrorOf } from "./api";
import { discourseConfig } from "./config";
import { discourseCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const _options = { signal, timeoutMs: 5_000 };
const _access = { baseUrl: "https://forum.example.com", apiKey: "key123", apiUsername: "alice" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: DISCOURSE_CREDENTIAL,
  data: { baseUrl: "https://forum.example.com", apiKey: "key123", apiUsername: "alice" },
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
  const definition = def("discourse.api");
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

describe("discourse config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      discourseConfig.safeParse({ resource: "topic", operation: "listLatest" }).success,
      true,
    );
    assert.equal(
      discourseConfig.safeParse({ resource: "user", operation: "listLatest" }).success,
      false,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["discourse.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["discourse.apiKey"],
    );
  });
});

describe("discourse credential", () => {
  it("needs the right type and fields", () => {
    assert.throws(() => discourseAccess(null), /needs a Discourse API key credential/);
    assert.throws(
      () =>
        discourseAccess({
          type: DISCOURSE_CREDENTIAL,
          data: { baseUrl: "", apiKey: "k", apiUsername: "u" },
        }),
      /no "baseUrl"/,
    );
    assert.throws(
      () =>
        discourseAccess({
          type: DISCOURSE_CREDENTIAL,
          data: { baseUrl: "https://f.com", apiKey: "", apiUsername: "u" },
        }),
      /no "apiKey"/,
    );
    assert.throws(
      () =>
        discourseAccess({
          type: DISCOURSE_CREDENTIAL,
          data: { baseUrl: "https://f.com", apiKey: "k", apiUsername: "" },
        }),
      /no "apiUsername"/,
    );
  });

  it("tests the credential with the session endpoint", async () => {
    const calls = mockFetch([{ body: { current_user: { username: "alice" } } }]);
    await discourseCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/session/current.json");
    assert.equal(headersOf(calls[0])["Api-Key"], "key123");
    assert.equal(headersOf(calls[0])["Api-Username"], "alice");
  });

  it("fails the test with the Discourse message", async () => {
    mockFetch([{ status: 401, body: { errors: ["Invalid API key"] } }]);
    await assert.rejects(
      Promise.resolve(discourseCredential.test?.(credential as never)),
      /Invalid API key.*did not accept/,
    );
  });
});

describe("discourse requests", () => {
  it("creates a topic", () => {
    const request = buildRequest(
      discourseConfig.parse({
        resource: "topic",
        operation: "create",
        title: "Hello",
        raw: "World",
        category: 5,
        tags: "news, updates",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/posts.json",
      body: {
        title: "Hello",
        raw: "World",
        category: 5,
        tags: ["news", "updates"],
      },
    });
  });

  it("shows Topic ID only where the node uses it", () => {
    const meta = discourseConfig.shape.topicId.meta() as {
      showWhen: { resource: string[]; operation: string[] }[];
    };
    const shown = (resource: string, operation: string) =>
      meta.showWhen.some(
        (rule) => rule.resource.includes(resource) && rule.operation.includes(operation),
      );
    assert.equal(shown("topic", "create"), false);
    assert.equal(shown("topic", "get"), true);
    assert.equal(shown("post", "create"), true);
  });

  it("gets a topic", () => {
    const request = buildRequest(
      discourseConfig.parse({ resource: "topic", operation: "get", topicId: 123 }),
    );
    assert.deepEqual(request, { method: "GET", path: "/t/123.json" });
  });

  it("lists latest topics", () => {
    const request = buildRequest(
      discourseConfig.parse({ resource: "topic", operation: "listLatest" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/latest.json" });
  });

  it("creates a post", () => {
    const request = buildRequest(
      discourseConfig.parse({
        resource: "post",
        operation: "create",
        topicId: 123,
        raw: "Reply text",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/posts.json",
      body: { topic_id: 123, raw: "Reply text" },
    });
  });

  it("gets a user", () => {
    const request = buildRequest(
      discourseConfig.parse({ resource: "user", operation: "get", username: "alice" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/u/alice.json" });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      discourseConfig.parse({ resource: "user", operation: "get", username: "alice/bob" }),
    );
    assert.equal(request.path, "/u/alice%2Fbob.json");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () =>
        buildRequest(
          discourseConfig.parse({ resource: "topic", operation: "create", title: "Hi" }),
        ),
      /needs content|raw/i,
    );
    assert.throws(
      () => buildRequest(discourseConfig.parse({ resource: "topic", operation: "get" })),
      /needs "topicId"/,
    );
    assert.throws(
      () => buildRequest(discourseConfig.parse({ resource: "user", operation: "get" })),
      /needs "username"/,
    );
  });
});

describe("discourse network calls", () => {
  it("sends auth headers and JSON body", async () => {
    const calls = mockFetch([{ body: { id: 1, title: "Hello" } }]);
    const result = await run({
      resource: "topic",
      operation: "create",
      title: "Hello",
      raw: "World",
    });

    assert.equal(calls[0]?.url, "https://forum.example.com/posts.json");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0])["Api-Key"], "key123");
    assert.equal(headersOf(calls[0])["Api-Username"], "alice");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { title: "Hello", raw: "World" });
    assert.deepEqual(result, { port: "out", data: { id: 1, title: "Hello" } });
  });

  it("runs get/list/create post/user operations", async () => {
    const calls = mockFetch([
      { body: { id: 123 } },
      { body: { topic_list: { topics: [] } } },
      { body: { id: 10 } },
      { body: { user: { username: "alice" } } },
    ]);

    assert.deepEqual(await run({ resource: "topic", operation: "get", topicId: 123 }), {
      port: "out",
      data: { id: 123 },
    });
    assert.deepEqual(await run({ resource: "topic", operation: "listLatest" }), {
      port: "out",
      data: { topic_list: { topics: [] } },
    });
    assert.deepEqual(
      await run({ resource: "post", operation: "create", topicId: 123, raw: "Hi" }),
      {
        port: "out",
        data: { id: 10 },
      },
    );
    assert.deepEqual(await run({ resource: "user", operation: "get", username: "alice" }), {
      port: "out",
      data: { user: { username: "alice" } },
    });

    assert.equal(urlOf(calls[0]).pathname, "/t/123.json");
    assert.equal(urlOf(calls[1]).pathname, "/latest.json");
    assert.equal(urlOf(calls[2]).pathname, "/posts.json");
    assert.equal(urlOf(calls[3]).pathname, "/u/alice.json");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "topic", operation: "get", topicId: 1 });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Discourse error shapes and status hints", async () => {
    mockFetch([{ status: 401, body: { errors: ["Invalid API key"] } }]);
    await assert.rejects(
      run({ resource: "topic", operation: "get", topicId: 1 }),
      /Invalid API key.*did not accept/,
    );

    mockFetch([
      { status: 403, body: { error: "You are not permitted to view the requested resource." } },
    ]);
    await assert.rejects(
      run({ resource: "topic", operation: "get", topicId: 1 }),
      /not permitted/i,
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "topic", operation: "get", topicId: 1 }, null),
      /needs a Discourse API key credential/,
    );
  });
});

describe("discourse error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = discourseErrorOf("GET /t/1.json", 403, { error: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /key123/);
    assert.equal(error.status, 403);
  });
});
