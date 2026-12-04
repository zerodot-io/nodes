// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { buildUrl, callUK, UK_CREDENTIAL, ukAccess, ukErrorOf } from "./api";
import { ukConfig } from "./config";
import { ukCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "https://status.example.com" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: UK_CREDENTIAL,
  data: { baseUrl: "https://status.example.com/" },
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

const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("uptime-kuma.api");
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

describe("uptime-kuma config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(ukConfig.safeParse({ resource: "statusPage", operation: "send" }).success, false);
    assert.equal(ukConfig.safeParse({ resource: "push", operation: "send" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["uptime-kuma.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["uptime-kuma.server"],
    );
  });
});

describe("uptime-kuma credential", () => {
  it("needs the right type and a base URL", () => {
    assert.throws(() => ukAccess(null), /needs an Uptime Kuma server credential/);
    assert.throws(() => ukAccess({ type: UK_CREDENTIAL, data: { baseUrl: " " } }), /no "baseUrl"/);
    assert.throws(
      () => ukAccess({ type: UK_CREDENTIAL, data: { baseUrl: "status.example.com" } }),
      /must start with http/,
    );
  });

  it("normalizes the base URL", () => {
    assert.deepEqual(ukAccess(credential), { baseUrl: "https://status.example.com" });
  });

  it("tests the server with a public endpoint", async () => {
    const calls = mockFetch([{ body: { type: "statusPage", config: {} } }]);
    await ukCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/entry-page");
    assert.equal(urlOf(calls[0]).origin, "https://status.example.com");
    assert.equal(headersOf(calls[0]).accept, "application/json");
  });

  it("fails the test with the Uptime Kuma message", async () => {
    mockFetch([{ status: 404, body: { msg: "Not Found" } }]);
    await assert.rejects(
      Promise.resolve(ukCredential.test?.(credential as never)),
      /Not Found.*did not find the resource/,
    );
  });
});

describe("uptime-kuma requests", () => {
  it("gets a status page", () => {
    const request = buildRequest(
      ukConfig.parse({ resource: "statusPage", operation: "get", slug: "main" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/status-page/main" });
  });

  it("gets a status page heartbeat", () => {
    const request = buildRequest(
      ukConfig.parse({ resource: "statusPage", operation: "getHeartbeat", slug: "main" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/status-page/heartbeat/main" });
  });

  it("sends a push heartbeat", () => {
    const request = buildRequest(
      ukConfig.parse({
        resource: "push",
        operation: "send",
        pushToken: "tok123",
        status: "up",
        msg: "OK",
        ping: 42,
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/push/tok123",
      query: { status: "up", msg: "OK", ping: 42 },
    });
  });

  it("omits empty push fields", () => {
    const request = buildRequest(
      ukConfig.parse({
        resource: "push",
        operation: "send",
        pushToken: "tok123",
        status: "down",
        msg: "  ",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/push/tok123",
      query: { status: "down" },
    });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      ukConfig.parse({ resource: "statusPage", operation: "get", slug: "a/b" }),
    );
    assert.equal(request.path, "/api/status-page/a%2Fb");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(ukConfig.parse({ resource: "statusPage", operation: "get" })),
      /needs "slug"/,
    );
    assert.throws(
      () => buildRequest(ukConfig.parse({ resource: "push", operation: "send" })),
      /needs "pushToken"/,
    );
  });
});

describe("uptime-kuma network calls", () => {
  it("gets a status page through the node", async () => {
    const calls = mockFetch([{ body: { config: { slug: "main" }, incident: null } }]);
    const result = await run({ resource: "statusPage", operation: "get", slug: "main" });
    assert.equal(calls[0]?.url, "https://status.example.com/api/status-page/main");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0])["user-agent"], "zerodot");
    assert.deepEqual(result, {
      port: "out",
      data: { config: { slug: "main" }, incident: null },
    });
  });

  it("gets heartbeat and sends push", async () => {
    const calls = mockFetch([
      { body: { heartbeatList: { "1": [] }, uptimeList: { "1_24": 1 } } },
      { body: { ok: true, msg: "Added Successfully." } },
    ]);

    assert.deepEqual(
      await run({ resource: "statusPage", operation: "getHeartbeat", slug: "main" }),
      { port: "out", data: { heartbeatList: { "1": [] }, uptimeList: { "1_24": 1 } } },
    );
    assert.deepEqual(
      await run({
        resource: "push",
        operation: "send",
        pushToken: "secret-token",
        status: "up",
        msg: "OK",
        ping: 12,
      }),
      { port: "out", data: { ok: true, msg: "Added Successfully." } },
    );

    assert.equal(urlOf(calls[0]).pathname, "/api/status-page/heartbeat/main");
    assert.equal(urlOf(calls[1]).pathname, "/api/push/secret-token");
    assert.equal(urlOf(calls[1]).searchParams.get("status"), "up");
    assert.equal(urlOf(calls[1]).searchParams.get("msg"), "OK");
    assert.equal(urlOf(calls[1]).searchParams.get("ping"), "12");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "statusPage", operation: "get", slug: "main" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Uptime Kuma errors and never leaks push tokens", async () => {
    mockFetch([{ status: 404, body: { msg: "Monitor not found" } }]);
    await assert.rejects(
      run({ resource: "push", operation: "send", pushToken: "secret-token", status: "up" }),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /secret-token/);
        assert.match(message, /Monitor not found/);
        assert.match(message, /\/api\/push\/<token>/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "statusPage", operation: "get", slug: "main" }, null),
      /needs an Uptime Kuma server credential/,
    );
  });
});

describe("uptime-kuma error helper", () => {
  it("formats errors", () => {
    const error = ukErrorOf("GET /api/status-page/main", 404, { msg: "Not Found" });
    assert.match(error.message, /Not Found/);
    assert.match(error.message, /did not find the resource/);
    assert.equal(error.status, 404);
  });
});

describe("uptime-kuma call", () => {
  it("redacts push tokens in direct call errors", async () => {
    mockFetch([{ status: 404, body: { msg: "Not Found" } }]);
    await assert.rejects(
      callUK(
        access,
        { method: "GET", path: "/api/push/secret-token", query: { status: "up" } },
        options,
      ),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /secret-token/);
        assert.match(message, /\/api\/push\/<token>/);
        return true;
      },
    );
  });
});

describe("uptime-kuma URLs", () => {
  it("keeps a sub-path in the base URL", () => {
    assert.equal(
      buildUrl("https://status.example.com/kuma", "/api/status-page/my-page"),
      "https://status.example.com/kuma/api/status-page/my-page",
    );
    assert.equal(
      buildUrl("https://status.example.com/kuma/", "/api/status-page/my-page"),
      "https://status.example.com/kuma/api/status-page/my-page",
    );
  });
});

describe("uptime-kuma pasted addresses", () => {
  it("removes dashboard and status page paths", () => {
    const base = (baseUrl: string) => ukAccess({ type: UK_CREDENTIAL, data: { baseUrl } }).baseUrl;
    assert.equal(base("https://status.example.com/dashboard"), "https://status.example.com");
    assert.equal(base("https://status.example.com/status/main/"), "https://status.example.com");
    assert.equal(
      base("https://host.example.com/kuma/dashboard/3"),
      "https://host.example.com/kuma",
    );
  });
});
