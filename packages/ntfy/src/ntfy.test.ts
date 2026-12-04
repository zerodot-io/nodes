// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { buildUrl, callNtfy, NTFY_CREDENTIAL, ntfyAccess, ntfyErrorOf } from "./api";
import { ntfyConfig } from "./config";
import { ntfyCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { serverUrl: "https://ntfy.example", accessToken: "ntfy-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: NTFY_CREDENTIAL,
  data: { serverUrl: "https://ntfy.example", accessToken: "ntfy-secret-token" },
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
  const definition = def("ntfy.api");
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

describe("ntfy config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      ntfyConfig.safeParse({ resource: "message", operation: "missing" }).success,
      false,
    );
    assert.equal(ntfyConfig.safeParse({ resource: "message", operation: "publish" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["ntfy.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["ntfy.credential"],
    );
  });
});

describe("ntfy credential", () => {
  it("needs the right type and a server URL", () => {
    assert.throws(() => ntfyAccess(null), /needs an ntfy server credential/);
    assert.throws(
      () => ntfyAccess({ type: NTFY_CREDENTIAL, data: { serverUrl: " " } }),
      /no "serverUrl"/,
    );
  });

  it("normalizes the server URL and access token", () => {
    assert.deepEqual(
      ntfyAccess({ type: NTFY_CREDENTIAL, data: { serverUrl: "https://ntfy.sh/" } }),
      {
        serverUrl: "https://ntfy.sh",
      },
    );
    assert.deepEqual(ntfyAccess(credential), access);
  });

  it("tests the server with the health endpoint", async () => {
    const calls = mockFetch([{ body: { healthy: true } }]);
    await ntfyCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v1/health");
    assert.equal(headersOf(calls[0]).authorization, "Bearer ntfy-secret-token");
  });

  it("fails the test with the ntfy message", async () => {
    mockFetch([{ status: 401, body: { error: "unauthorized" } }]);
    await assert.rejects(
      Promise.resolve(ntfyCredential.test?.(credential as never)),
      /unauthorized.*did not accept the access token/,
    );
  });
});

describe("ntfy requests", () => {
  it("publishes a message", () => {
    const request = buildRequest(
      ntfyConfig.parse({
        resource: "message",
        operation: "publish",
        topic: "alerts",
        message: "Hello",
        title: "Greeting",
        priority: 4,
        tags: "warning, skull",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/",
      body: {
        topic: "alerts",
        message: "Hello",
        priority: 4,
        title: "Greeting",
        tags: ["warning", "skull"],
      },
    });
  });

  it("gets cached messages", () => {
    const request = buildRequest(
      ntfyConfig.parse({
        resource: "message",
        operation: "get",
        topic: "alerts",
        since: "10m",
        limit: 5,
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/alerts/json",
      query: { poll: 1, since: "10m", limit: 5 },
    });
  });

  it("encodes topic path segments", () => {
    const request = buildRequest(
      ntfyConfig.parse({ resource: "message", operation: "get", topic: "a/b" }),
    );
    assert.equal(request.path, "/a%2Fb/json");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () =>
        buildRequest(
          ntfyConfig.parse({ resource: "message", operation: "publish", topic: "alerts" }),
        ),
      /needs "message"/,
    );
    assert.throws(
      () => buildRequest(ntfyConfig.parse({ resource: "message", operation: "get" })),
      /needs "topic"/,
    );
  });
});

describe("ntfy network calls", () => {
  it("sends auth and JSON body for publish", async () => {
    const calls = mockFetch([{ body: { id: "1", topic: "alerts", message: "Hello" } }]);
    const result = await run({
      resource: "message",
      operation: "publish",
      topic: "alerts",
      message: "Hello",
    });
    assert.equal(calls[0]?.url, "https://ntfy.example/");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer ntfy-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), {
      topic: "alerts",
      message: "Hello",
      priority: 3,
    });
    assert.deepEqual(result, {
      port: "out",
      data: { id: "1", topic: "alerts", message: "Hello" },
    });
  });

  it("gets cached messages and parses NDJSON", async () => {
    const calls = mockFetch([
      {
        text: '{"id":"1","event":"message","message":"one"}\n{"id":"2","event":"message","message":"two"}\n',
      },
    ]);
    const result = await run({ resource: "message", operation: "get", topic: "alerts" });
    assert.equal(urlOf(calls[0]).pathname, "/alerts/json");
    assert.equal(urlOf(calls[0]).searchParams.get("poll"), "1");
    assert.equal(urlOf(calls[0]).searchParams.get("since"), "all");
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "100");
    assert.deepEqual(result, {
      port: "out",
      data: {
        messages: [
          { id: "1", event: "message", message: "one" },
          { id: "2", event: "message", message: "two" },
        ],
      },
    });
  });

  it("omits auth when no access token is configured", async () => {
    const calls = mockFetch([{ body: { healthy: true } }]);
    await run(
      { resource: "message", operation: "get", topic: "alerts" },
      { type: NTFY_CREDENTIAL, data: { serverUrl: "https://ntfy.example" } },
    );
    assert.equal(headersOf(calls[0]).authorization, undefined);
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "message", operation: "get", topic: "alerts" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps ntfy errors and status hints", async () => {
    mockFetch([{ status: 403, body: { error: "forbidden" } }]);
    await assert.rejects(
      run({ resource: "message", operation: "publish", topic: "alerts", message: "hi" }),
      /forbidden.*may lack permission/,
    );

    mockFetch([{ status: 429, body: { error: "rate limit reached" } }]);
    await assert.rejects(
      run({ resource: "message", operation: "get", topic: "alerts" }),
      /rate limit reached/i,
    );
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([{ status: 401, body: { error: "unauthorized" } }]);
    await assert.rejects(
      callNtfy(access, { method: "GET", path: "/v1/health" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /ntfy-secret-token/);
        assert.match(message, /did not accept the access token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "message", operation: "publish", topic: "alerts", message: "hi" }, null),
      /needs an ntfy server credential/,
    );
  });
});

describe("ntfy error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = ntfyErrorOf("GET /v1/health", 403, { error: "forbidden" });
    assert.match(error.message, /forbidden/);
    assert.doesNotMatch(error.message, /ntfy-secret-token/);
    assert.equal(error.status, 403);
  });
});

describe("ntfy URLs", () => {
  it("keeps a sub-path in the base URL", () => {
    assert.equal(
      buildUrl("https://ntfy.example.com/push", "/json"),
      "https://ntfy.example.com/push/json",
    );
    assert.equal(
      buildUrl("https://ntfy.example.com/push/", "/json"),
      "https://ntfy.example.com/push/json",
    );
  });
});
