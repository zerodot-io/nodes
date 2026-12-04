// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callPushover, PUSHOVER_CREDENTIAL, pushoverAccess, pushoverErrorOf } from "./api";
import { pushoverConfig } from "./config";
import { pushoverCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { apiToken: "app-token-secret", userKey: "user-key-secret" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: PUSHOVER_CREDENTIAL,
  data: { apiToken: access.apiToken, userKey: access.userKey },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; text?: string; headers?: Record<string, string> };

function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const body = answer.text ?? (answer.status === 204 ? "" : JSON.stringify(answer.body ?? {}));
    return new Response(answer.status === 204 ? null : body, {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): URLSearchParams =>
  new URLSearchParams(String(call?.init.body ?? ""));
const headersOf = (call: Call | undefined): Record<string, string> =>
  (call?.init.headers as Record<string, string>) ?? {};
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("pushover.api");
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

describe("pushover config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      pushoverConfig.safeParse({ resource: "message", operation: "get" }).success,
      false,
    );
    assert.equal(
      pushoverConfig.safeParse({ resource: "receipt", operation: "send" }).success,
      false,
    );
    assert.equal(
      pushoverConfig.safeParse({ resource: "message", operation: "send", message: "hi" }).success,
      true,
    );
  });

  it("rejects emergency priority without retry/expire", () => {
    assert.equal(
      pushoverConfig.safeParse({
        resource: "message",
        operation: "send",
        message: "Fire",
        priority: 2,
      }).success,
      false,
    );
    assert.equal(
      pushoverConfig.safeParse({
        resource: "message",
        operation: "send",
        message: "Fire",
        priority: 2,
        retry: 30,
        expire: 3600,
      }).success,
      true,
    );
  });

  it("rejects html and monospace together", () => {
    assert.equal(
      pushoverConfig.safeParse({
        resource: "message",
        operation: "send",
        message: "Hi",
        html: true,
        monospace: true,
      }).success,
      false,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["pushover.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["pushover.api"],
    );
  });
});

describe("pushover credential", () => {
  it("needs the right type and fields", () => {
    assert.throws(() => pushoverAccess(null), /needs a Pushover credential/);
    assert.throws(
      () => pushoverAccess({ type: PUSHOVER_CREDENTIAL, data: { apiToken: "x", userKey: " " } }),
      /no "userKey"/,
    );
    assert.throws(
      () => pushoverAccess({ type: PUSHOVER_CREDENTIAL, data: { apiToken: "", userKey: "y" } }),
      /no "apiToken"/,
    );
  });

  it("tests the credential with users/validate", async () => {
    const calls = mockFetch([{ body: { status: 1, request: "req-1", devices: [] } }]);
    await pushoverCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/1/users/validate.json");
    assert.equal(calls[0]?.init.method, "POST");
    const body = bodyOf(calls[0]);
    assert.equal(body.get("token"), access.apiToken);
    assert.equal(body.get("user"), access.userKey);
  });
});

describe("pushover requests", () => {
  it("builds message.send with optional fields", () => {
    const request = buildRequest(
      pushoverConfig.parse({
        resource: "message",
        operation: "send",
        message: "Hello",
        title: "Hi",
        device: "phone",
        priority: 1,
        sound: "pushover",
        html: true,
        url: "https://example.com",
        urlTitle: "Example",
        timestamp: 1700000000,
        ttl: 3600,
      }),
      access,
    );
    assert.equal(request.method, "POST");
    assert.equal(request.path, "/messages.json");
    assert.deepEqual(request.body, {
      token: access.apiToken,
      user: access.userKey,
      message: "Hello",
      title: "Hi",
      device: "phone",
      priority: 1,
      sound: "pushover",
      html: 1,
      url: "https://example.com",
      url_title: "Example",
      timestamp: 1700000000,
      ttl: 3600,
    });
  });

  it("builds emergency message.send", () => {
    const request = buildRequest(
      pushoverConfig.parse({
        resource: "message",
        operation: "send",
        message: "Fire",
        priority: 2,
        retry: 60,
        expire: 3600,
        callback: "https://example.com/cb",
        tags: "alert,urgent",
      }),
      access,
    );
    assert.equal(request.body?.priority, 2);
    assert.equal(request.body?.retry, 60);
    assert.equal(request.body?.expire, 3600);
    assert.equal(request.body?.callback, "https://example.com/cb");
    assert.equal(request.body?.tags, "alert,urgent");
  });

  it("uses userKey override", () => {
    const request = buildRequest(
      pushoverConfig.parse({
        resource: "message",
        operation: "send",
        message: "Hello",
        userKey: "override-user",
      }),
      access,
    );
    assert.equal(request.body?.user, "override-user");
  });

  it("builds user.validate", () => {
    const request = buildRequest(
      pushoverConfig.parse({ resource: "user", operation: "validate", device: "iphone" }),
      access,
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/users/validate.json",
      body: { token: access.apiToken, user: access.userKey, device: "iphone" },
    });
  });

  it("builds receipt.get and receipt.cancel", () => {
    const getReq = buildRequest(
      pushoverConfig.parse({ resource: "receipt", operation: "get", receipt: "rcpt_123" }),
      access,
    );
    assert.deepEqual(getReq, {
      method: "GET",
      path: "/receipts/rcpt_123.json",
      query: { token: access.apiToken },
    });

    const cancelReq = buildRequest(
      pushoverConfig.parse({ resource: "receipt", operation: "cancel", receipt: "rcpt_123" }),
      access,
    );
    assert.deepEqual(cancelReq, {
      method: "POST",
      path: "/receipts/rcpt_123/cancel.json",
      body: { token: access.apiToken },
    });
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => pushoverConfig.parse({ resource: "message", operation: "send" }),
      /message/i,
    );
    assert.throws(
      () => pushoverConfig.parse({ resource: "receipt", operation: "get" }),
      /receipt/i,
    );
  });
});

describe("pushover network calls", () => {
  it("sends message.send and returns output", async () => {
    const calls = mockFetch([{ body: { status: 1, request: "req-1" } }]);
    const result = await run({ resource: "message", operation: "send", message: "Hello" });
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(urlOf(calls[0]).pathname, "/1/messages.json");
    assert.equal(
      headersOf(calls[0])["content-type"],
      "application/x-www-form-urlencoded; charset=UTF-8",
    );
    const body = bodyOf(calls[0]);
    assert.equal(body.get("token"), access.apiToken);
    assert.equal(body.get("user"), access.userKey);
    assert.equal(body.get("message"), "Hello");
    assert.deepEqual(result, { port: "out", data: { status: 1, request: "req-1" } });
  });

  it("runs user.validate, receipt.get and receipt.cancel", async () => {
    const calls = mockFetch([
      { body: { status: 1, request: "r1", devices: ["iphone"] } },
      { body: { status: 1, acknowledged: 0, expired: 0 } },
      { body: { status: 1, request: "r3" } },
    ]);

    assert.deepEqual(await run({ resource: "user", operation: "validate", device: "iphone" }), {
      port: "out",
      data: { status: 1, request: "r1", devices: ["iphone"] },
    });
    assert.deepEqual(await run({ resource: "receipt", operation: "get", receipt: "rcpt_123" }), {
      port: "out",
      data: { status: 1, acknowledged: 0, expired: 0 },
    });
    assert.deepEqual(await run({ resource: "receipt", operation: "cancel", receipt: "rcpt_123" }), {
      port: "out",
      data: { status: 1, request: "r3" },
    });

    assert.equal(urlOf(calls[1]).pathname, "/1/receipts/rcpt_123.json");
    assert.equal(urlOf(calls[1]).searchParams.get("token"), access.apiToken);
    assert.equal(calls[2]?.init.method, "POST");
    assert.equal(urlOf(calls[2]).pathname, "/1/receipts/rcpt_123/cancel.json");
  });

  it("maps Pushover errors and never leaks secrets", async () => {
    mockFetch([
      {
        status: 400,
        body: { status: 0, request: "req-bad", errors: ["user identifier is invalid"] },
      },
    ]);
    await assert.rejects(
      run({ resource: "message", operation: "send", message: "Hello" }),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.match(message, /user identifier is invalid/);
        assert.match(message, /Request req-bad/);
        assert.doesNotMatch(message, /app-token-secret/);
        assert.doesNotMatch(message, /user-key-secret/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "message", operation: "send", message: "Hi" }, null),
      /needs a Pushover credential/,
    );
  });
});

describe("pushover error helper", () => {
  it("formats errors without leaking secrets", () => {
    const headers = new Headers();
    headers.set("x-limit-app-remaining", "100");
    const error = pushoverErrorOf(
      "POST /messages.json",
      429,
      { status: 0, request: "r1", errors: ["application quota exceeded"] },
      headers,
    );
    assert.match(error.message, /application quota exceeded/);
    assert.match(error.message, /rate limit/i);
    assert.equal(error.status, 429);
    assert.equal(error.request, "r1");
    assert.deepEqual(error.errors, ["application quota exceeded"]);
  });
});

describe("pushover call helper", () => {
  it("throws on invalid JSON response", async () => {
    mockFetch([{ status: 200, text: "not-json" }]);
    await assert.rejects(
      callPushover(
        access,
        { method: "GET", path: "/receipts/x.json", query: { token: access.apiToken } },
        options,
      ),
      /returned invalid JSON/,
    );
  });
});
