// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { GOTIFY_CREDENTIAL, gotifyAccess, gotifyErrorOf } from "./api";
import { gotifyConfig } from "./config";
import { gotifyCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const _options = { signal, timeoutMs: 5_000 };
const _access = {
  serverUrl: "https://gotify.example.com",
  appToken: "app-secret-token",
  clientToken: "client-secret-token",
};
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: GOTIFY_CREDENTIAL,
  data: {
    serverUrl: "https://gotify.example.com/",
    appToken: "app-secret-token",
    clientToken: "client-secret-token",
  },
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
  const definition = def("gotify.api");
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

describe("gotify config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      gotifyConfig.safeParse({ resource: "application", operation: "create" }).success,
      false,
    );
    assert.equal(
      gotifyConfig.safeParse({ resource: "application", operation: "getAll" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["gotify.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["gotify.credential"],
    );
  });

  it("describes only the operations that exist", () => {
    assert.doesNotMatch(nodes[0]?.description ?? "", /manage applications|clients/);
  });
});

describe("gotify credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => gotifyAccess(null), /needs a Gotify server credential/);
    assert.throws(
      () => gotifyAccess({ type: GOTIFY_CREDENTIAL, data: { serverUrl: " ", appToken: "a" } }),
      /no "serverUrl"/,
    );
    assert.throws(
      () =>
        gotifyAccess({
          type: GOTIFY_CREDENTIAL,
          data: { serverUrl: "https://gotify.example.com", appToken: " " },
        }),
      /no "appToken"/,
    );
  });

  it("normalizes the server URL and accepts an optional client token", () => {
    assert.deepEqual(
      gotifyAccess({
        type: GOTIFY_CREDENTIAL,
        data: {
          serverUrl: "https://gotify.example.com///",
          appToken: " app ",
          clientToken: " client ",
        },
      }),
      {
        serverUrl: "https://gotify.example.com",
        appToken: "app",
        clientToken: "client",
      },
    );
    assert.deepEqual(
      gotifyAccess({
        type: GOTIFY_CREDENTIAL,
        data: { serverUrl: "https://gotify.example.com", appToken: "app", clientToken: " " },
      }),
      { serverUrl: "https://gotify.example.com", appToken: "app" },
    );
  });

  it("tests the server with the version endpoint", async () => {
    const calls = mockFetch([{ body: { version: "2.4.0" } }]);
    await gotifyCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/version");
    assert.equal(headersOf(calls[0])["x-gotify-key"], undefined);
  });

  it("fails the test with the Gotify message", async () => {
    mockFetch([{ status: 500, body: { error: "Internal Server Error" } }]);
    await assert.rejects(
      Promise.resolve(gotifyCredential.test?.(credential as never)),
      /Internal Server Error/,
    );
  });
});

describe("gotify requests", () => {
  it("creates a message", () => {
    const request = buildRequest(
      gotifyConfig.parse({
        resource: "message",
        operation: "create",
        title: "Hello",
        message: "World",
        priority: 7,
        extras: { "client::display": { contentType: "text/markdown" } },
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/message",
      auth: "app",
      body: {
        message: "World",
        title: "Hello",
        priority: 7,
        extras: { "client::display": { contentType: "text/markdown" } },
      },
    });
  });

  it("gets all messages", () => {
    const request = buildRequest(
      gotifyConfig.parse({ resource: "message", operation: "getAll", limit: 20, since: 10 }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/message",
      auth: "client",
      query: { limit: 20, since: 10 },
    });
  });

  it("deletes a message", () => {
    const request = buildRequest(
      gotifyConfig.parse({ resource: "message", operation: "delete", messageId: 42 }),
    );
    assert.deepEqual(request, {
      method: "DELETE",
      path: "/message/42",
      auth: "client",
    });
  });

  it("gets all applications", () => {
    const request = buildRequest(
      gotifyConfig.parse({ resource: "application", operation: "getAll" }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/application",
      auth: "client",
    });
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(gotifyConfig.parse({ resource: "message", operation: "create" })),
      /needs "message"/,
    );
    assert.throws(
      () => buildRequest(gotifyConfig.parse({ resource: "message", operation: "delete" })),
      /needs "messageId"/,
    );
  });
});

describe("gotify network calls", () => {
  it("creates a message with the app token", async () => {
    const calls = mockFetch([{ body: { id: 1, message: "World", title: "Hello", priority: 5 } }]);
    const result = await run({
      resource: "message",
      operation: "create",
      title: "Hello",
      message: "World",
    });
    assert.equal(calls[0]?.url, "https://gotify.example.com/message");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0])["x-gotify-key"], "app-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { message: "World", title: "Hello", priority: 5 });
    assert.deepEqual(result, {
      port: "out",
      data: { id: 1, message: "World", title: "Hello", priority: 5 },
    });
  });

  it("gets and deletes messages with the client token", async () => {
    const calls = mockFetch([
      { body: { messages: [{ id: 1 }], paging: { limit: 20 } } },
      { status: 200, body: {} },
    ]);

    assert.deepEqual(await run({ resource: "message", operation: "getAll", limit: 20 }), {
      port: "out",
      data: { messages: [{ id: 1 }], paging: { limit: 20 } },
    });
    assert.deepEqual(await run({ resource: "message", operation: "delete", messageId: 1 }), {
      port: "out",
      data: {},
    });

    assert.equal(urlOf(calls[0]).pathname, "/message");
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "20");
    assert.equal(headersOf(calls[0])["x-gotify-key"], "client-secret-token");
    assert.equal(calls[1]?.init.method, "DELETE");
    assert.equal(urlOf(calls[1]).pathname, "/message/1");
    assert.equal(headersOf(calls[1])["x-gotify-key"], "client-secret-token");
  });

  it("gets applications with the client token", async () => {
    const calls = mockFetch([{ body: [{ id: 1, name: "App" }] }]);
    const result = await run({ resource: "application", operation: "getAll" });
    assert.equal(urlOf(calls[0]).pathname, "/application");
    assert.equal(headersOf(calls[0])["x-gotify-key"], "client-secret-token");
    assert.deepEqual(result, { port: "out", data: { value: [{ id: 1, name: "App" }] } });
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "message", operation: "delete", messageId: 1 });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("fails when a client token is required but missing", async () => {
    const cred: Cred = {
      type: GOTIFY_CREDENTIAL,
      data: { serverUrl: "https://gotify.example.com", appToken: "app-secret-token" },
    };
    await assert.rejects(
      run({ resource: "message", operation: "getAll" }, cred),
      /needs a client token/,
    );
  });

  it("maps Gotify errors and never leaks tokens", async () => {
    mockFetch([{ status: 401, body: { error: "Unauthorized", errorDescription: "Bad token" } }]);
    await assert.rejects(run({ resource: "message", operation: "getAll" }), (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      assert.match(message, /Bad token/);
      assert.match(message, /did not accept the token/);
      assert.doesNotMatch(message, /app-secret-token/);
      assert.doesNotMatch(message, /client-secret-token/);
      return true;
    });
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "message", operation: "create", message: "Hi" }, null),
      /needs a Gotify server credential/,
    );
  });
});

describe("gotify error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = gotifyErrorOf("GET /message", 403, { errorDescription: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /app-secret-token/);
    assert.equal(error.status, 403);
  });
});
