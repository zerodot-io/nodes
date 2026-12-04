// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { buildUrl, callPiHole, login, PIHOLE_CREDENTIAL, piholeAccess, piholeErrorOf } from "./api";
import { piholeConfig } from "./config";
import { piholeCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "http://pi.hole", password: "secret-password" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: PIHOLE_CREDENTIAL,
  data: { baseUrl: "http://pi.hole", password: "secret-password" },
};
const authAnswer = {
  body: {
    session: { valid: true, totp: false, sid: "sid-123", csrf: "csrf-123", validity: 300 },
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
  let served = 0;
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    // A logout answers 204 and does not use up the queued answers.
    const isLogout = init.method === "DELETE";
    const answer = isLogout ? { status: 204 } : (answers[served++] ?? { body: {} });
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
  const definition = def("pihole.api");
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

describe("pihole config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(piholeConfig.safeParse({ resource: "stats", operation: "enable" }).success, false);
    assert.equal(
      piholeConfig.safeParse({ resource: "blocking", operation: "getStatus" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["pihole.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["pihole.api"],
    );
  });
});

describe("pihole credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => piholeAccess(null), /needs a Pi-hole credential/);
    assert.throws(
      () =>
        piholeAccess({
          type: PIHOLE_CREDENTIAL,
          data: { baseUrl: "http://pi.hole", password: "" },
        }),
      /no "password"/,
    );
    assert.throws(
      () =>
        piholeAccess({
          type: PIHOLE_CREDENTIAL,
          data: { baseUrl: "", password: "secret" },
        }),
      /no "baseUrl"/,
    );
  });

  it("normalizes the base URL", () => {
    const resolved = piholeAccess({
      type: PIHOLE_CREDENTIAL,
      data: { baseUrl: "http://pi.hole/", password: "secret" },
    });
    assert.equal(resolved.baseUrl, "http://pi.hole");
  });

  it("tests the credential by logging in", async () => {
    const calls = mockFetch([authAnswer]);
    await piholeCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/auth");
    assert.equal(calls[0]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[0]), { password: "secret-password" });
  });

  it("fails the test with the Pi-hole message", async () => {
    mockFetch([{ status: 401, body: { error: { key: "unauthorized", message: "Unauthorized" } } }]);
    await assert.rejects(
      Promise.resolve(piholeCredential.test?.(credential as never)),
      /Unauthorized.*did not accept the password/,
    );
  });
});

describe("pihole requests", () => {
  it("builds stats requests", () => {
    assert.deepEqual(
      buildRequest(piholeConfig.parse({ resource: "stats", operation: "getSummary" })),
      {
        method: "GET",
        path: "/api/stats/summary",
      },
    );
    assert.deepEqual(
      buildRequest(
        piholeConfig.parse({ resource: "stats", operation: "getRecentBlocked", count: 5 }),
      ),
      { method: "GET", path: "/api/stats/recent_blocked", query: { count: 5 } },
    );
  });

  it("builds blocking requests", () => {
    assert.deepEqual(
      buildRequest(piholeConfig.parse({ resource: "blocking", operation: "getStatus" })),
      { method: "GET", path: "/api/dns/blocking" },
    );
    assert.deepEqual(
      buildRequest(piholeConfig.parse({ resource: "blocking", operation: "enable" })),
      {
        method: "POST",
        path: "/api/dns/blocking",
        body: { blocking: true },
      },
    );
    assert.deepEqual(
      buildRequest(piholeConfig.parse({ resource: "blocking", operation: "disable", timer: 300 })),
      { method: "POST", path: "/api/dns/blocking", body: { blocking: false, timer: 300 } },
    );
  });

  it("builds query requests", () => {
    assert.deepEqual(
      buildRequest(piholeConfig.parse({ resource: "queries", operation: "getRecent", length: 25 })),
      { method: "GET", path: "/api/queries", query: { length: 25 } },
    );
  });
});

describe("pihole network calls", () => {
  it("authenticates and sends the session header", async () => {
    const calls = mockFetch([authAnswer, { body: { queries: { total: 1 } } }]);
    const result = await run({ resource: "stats", operation: "getSummary" });

    assert.equal(calls.length, 3);
    assert.equal(urlOf(calls[0]).pathname, "/api/auth");
    assert.equal(urlOf(calls[1]).toString(), "http://pi.hole/api/stats/summary");
    assert.equal(calls[1]?.init.method, "GET");
    assert.equal(headersOf(calls[1])["X-FTL-SID"], "sid-123");
    assert.equal(headersOf(calls[1]).accept, "application/json");
    assert.deepEqual(result, { port: "out", data: { queries: { total: 1 } } });
  });

  it("runs blocking and query operations", async () => {
    const calls = mockFetch([
      authAnswer,
      { body: { blocking: "enabled", timer: null } },
      authAnswer,
      { body: { blocking: "enabled", timer: null } },
      authAnswer,
      { body: { blocking: "disabled", timer: 300 } },
      authAnswer,
      { body: { queries: [] } },
    ]);

    assert.deepEqual(await run({ resource: "blocking", operation: "getStatus" }), {
      port: "out",
      data: { blocking: "enabled", timer: null },
    });
    assert.deepEqual(await run({ resource: "blocking", operation: "enable" }), {
      port: "out",
      data: { blocking: "enabled", timer: null },
    });
    assert.deepEqual(await run({ resource: "blocking", operation: "disable", timer: 300 }), {
      port: "out",
      data: { blocking: "disabled", timer: 300 },
    });
    assert.deepEqual(await run({ resource: "queries", operation: "getRecent", length: 10 }), {
      port: "out",
      data: { queries: [] },
    });

    assert.equal(urlOf(calls[1]).pathname, "/api/dns/blocking");
    assert.equal(calls[4]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[4]), { blocking: true });
    assert.deepEqual(bodyOf(calls[7]), { blocking: false, timer: 300 });
    assert.equal(urlOf(calls[10]).pathname, "/api/queries");
    assert.equal(urlOf(calls[10]).searchParams.get("length"), "10");
  });

  it("gets recently blocked domains", async () => {
    const calls = mockFetch([authAnswer, { body: { blocked: ["doubleclick.net"] } }]);
    const result = await run({ resource: "stats", operation: "getRecentBlocked", count: 1 });
    assert.deepEqual(result, { port: "out", data: { blocked: ["doubleclick.net"] } });
    assert.equal(urlOf(calls[1]).pathname, "/api/stats/recent_blocked");
    assert.equal(urlOf(calls[1]).searchParams.get("count"), "1");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([authAnswer, { status: 204 }]);
    const result = await run({ resource: "blocking", operation: "enable" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Pi-hole error shapes and status hints", async () => {
    mockFetch([authAnswer, { status: 401, body: { error: { message: "Unauthorized" } } }]);
    await assert.rejects(
      run({ resource: "stats", operation: "getSummary" }),
      /Unauthorized.*did not accept the password/,
    );

    mockFetch([authAnswer, { status: 404, body: { error: { message: "Not found" } } }]);
    await assert.rejects(
      run({ resource: "stats", operation: "getSummary" }),
      /Not found.*could not find the requested resource/,
    );
  });

  it("never leaks the password or session in errors", async () => {
    mockFetch([authAnswer, { status: 401, body: { error: { message: "Unauthorized" } } }]);
    await assert.rejects(
      callPiHole(access, { method: "GET", path: "/api/stats/summary" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /secret-password/);
        assert.doesNotMatch(message, /sid-123/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "stats", operation: "getSummary" }, null),
      /needs a Pi-hole credential/,
    );
  });
});

describe("pihole auth", () => {
  it("returns the session from a successful login", async () => {
    mockFetch([authAnswer]);
    const session = await login(access, options);
    assert.deepEqual(session, { sid: "sid-123", csrf: "csrf-123" });
  });

  it("fails when the session is invalid", async () => {
    mockFetch([{ body: { session: { valid: false, sid: null } } }]);
    await assert.rejects(login(access, options), /Session is not valid/);
  });
});

describe("pihole error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = piholeErrorOf("GET /api/stats/summary", 403, {
      error: { message: "Forbidden" },
    });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /secret-password/);
    assert.equal(error.status, 403);
  });
});

describe("pihole sessions and URLs", () => {
  it("ends the session after each call", async () => {
    const calls = mockFetch([authAnswer, { body: { queries: { total: 1 } } }]);
    await run({ resource: "stats", operation: "getSummary" });
    const logout = calls[2];
    assert.equal(logout?.init.method, "DELETE");
    assert.equal(urlOf(logout).pathname, "/api/auth");
    assert.equal(headersOf(logout)["X-FTL-SID"], "sid-123");
  });

  it("ends the session even when the call fails", async () => {
    const calls = mockFetch([authAnswer, { status: 500, body: { error: { message: "Boom" } } }]);
    await assert.rejects(run({ resource: "stats", operation: "getSummary" }), /Boom/);
    assert.equal(calls[2]?.init.method, "DELETE");
  });

  it("does not fail the call when logout fails", async () => {
    let count = 0;
    mock.method(globalThis, "fetch", async () => {
      count += 1;
      if (count === 1) return new Response(JSON.stringify(authAnswer.body), { status: 200 });
      if (count === 2) return new Response("{}", { status: 200 });
      throw new TypeError("network down");
    });
    const result = await run({ resource: "stats", operation: "getSummary" });
    assert.deepEqual(result, { port: "out", data: {} });
  });

  it("keeps a sub-path in the base URL", () => {
    assert.equal(
      buildUrl("http://host.example.com/pihole", "/api/stats/summary"),
      "http://host.example.com/pihole/api/stats/summary",
    );
    assert.equal(
      buildUrl("http://host.example.com/pihole/", "/api/queries", { length: 5 }),
      "http://host.example.com/pihole/api/queries?length=5",
    );
  });
});

describe("pihole pasted addresses", () => {
  it("removes the web interface and API paths, and keeps a proxy sub-path", () => {
    const base = (baseUrl: string) =>
      piholeAccess({ type: PIHOLE_CREDENTIAL, data: { baseUrl, password: "p" } }).baseUrl;
    assert.equal(base("http://pi.hole/admin/"), "http://pi.hole");
    assert.equal(base("http://pi.hole/admin/login"), "http://pi.hole");
    assert.equal(base("http://pi.hole/api"), "http://pi.hole");
    assert.equal(base("http://host/pihole/admin"), "http://host/pihole");
    assert.equal(base("http://host/pihole/"), "http://host/pihole");
  });
});
