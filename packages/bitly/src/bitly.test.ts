// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { BITLY_CREDENTIAL, bitlyAccess, bitlyErrorOf, callBitly } from "./api";
import { bitlyConfig } from "./config";
import { bitlyCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { accessToken: "bitly-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: BITLY_CREDENTIAL, data: { accessToken: "bitly-secret-token" } };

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
  const definition = def("bitly.api");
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

describe("bitly config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      bitlyConfig.safeParse({ resource: "bitlink", operation: "unknown" }).success,
      false,
    );
    assert.equal(
      bitlyConfig.safeParse({ resource: "bitlink", operation: "getMany" }).success,
      false,
    );
    assert.equal(
      bitlyConfig.safeParse({ resource: "bitlink", operation: "create", longUrl: "https://a.test" })
        .success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["bitly.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["bitly.accessToken"],
    );
  });
});

describe("bitly credential", () => {
  it("needs the right type and a token", () => {
    assert.throws(() => bitlyAccess(null), /needs a Bitly access token credential/);
    assert.throws(
      () => bitlyAccess({ type: BITLY_CREDENTIAL, data: { accessToken: " " } }),
      /no "accessToken"/,
    );
  });

  it("tests the token with the user endpoint", async () => {
    const calls = mockFetch([{ body: { login: "test" } }]);
    await bitlyCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v4/user");
    assert.equal(headersOf(calls[0]).authorization, "Bearer bitly-secret-token");
  });

  it("fails the test with the Bitly message", async () => {
    mockFetch([{ status: 403, body: { message: "FORBIDDEN" } }]);
    await assert.rejects(
      Promise.resolve(bitlyCredential.test?.(credential as never)),
      /FORBIDDEN.*Bitly denied this action/,
    );
  });
});

describe("bitly requests", () => {
  it("creates a bitlink", () => {
    const request = buildRequest(
      bitlyConfig.parse({
        resource: "bitlink",
        operation: "create",
        longUrl: "https://example.com/docs",
        domain: "bit.ly",
        groupGuid: "Ba1bc23dE4F",
        title: "Docs",
        tags: ["docs", "api"],
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/v4/bitlinks",
      body: {
        long_url: "https://example.com/docs",
        domain: "bit.ly",
        group_guid: "Ba1bc23dE4F",
        title: "Docs",
        tags: ["docs", "api"],
      },
    });
  });

  it("gets a bitlink", () => {
    const request = buildRequest(
      bitlyConfig.parse({ resource: "bitlink", operation: "get", bitlink: "bit.ly/abc123" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/v4/bitlinks/bit.ly/abc123" });
  });

  it("updates a bitlink", () => {
    const request = buildRequest(
      bitlyConfig.parse({
        resource: "bitlink",
        operation: "update",
        bitlink: "bit.ly/abc123",
        title: "Updated",
        archived: true,
        tags: ["new"],
        longUrl: "https://example.com/new",
      }),
    );
    assert.deepEqual(request, {
      method: "PATCH",
      path: "/v4/bitlinks/bit.ly/abc123",
      body: {
        long_url: "https://example.com/new",
        title: "Updated",
        tags: ["new"],
        archived: true,
      },
    });
  });

  it("lists bitlinks by group", () => {
    const request = buildRequest(
      bitlyConfig.parse({
        resource: "bitlink",
        operation: "getMany",
        groupGuid: "Ba1bc23dE4F",
        size: 10,
        searchAfter: "token",
        query: "docs",
        archivedFilter: "both",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/v4/groups/Ba1bc23dE4F/bitlinks",
      query: {
        archived: "both",
        size: 10,
        search_after: "token",
        query: "docs",
      },
    });
  });

  it("gets clicks summary", () => {
    const request = buildRequest(
      bitlyConfig.parse({
        resource: "bitlink",
        operation: "getClicksSummary",
        bitlink: "bit.ly/abc123",
        unit: "month",
        units: 1,
        unitReference: "2026-01-01T00:00:00+0000",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/v4/bitlinks/bit.ly/abc123/clicks/summary",
      query: {
        unit: "month",
        units: 1,
        unit_reference: "2026-01-01T00:00:00+0000",
      },
    });
  });

  it("marks Long URL and Group GUID as required only where needed", () => {
    const required = (field: "longUrl" | "groupGuid") =>
      (bitlyConfig.shape[field].meta() as { requiredWhen?: unknown }).requiredWhen;
    assert.deepEqual(required("longUrl"), { resource: ["bitlink"], operation: ["create"] });
    assert.deepEqual(required("groupGuid"), { resource: ["bitlink"], operation: ["getMany"] });
  });

  it("removes a scheme from the bitlink", () => {
    assert.equal(
      buildRequest(
        bitlyConfig.parse({
          resource: "bitlink",
          operation: "get",
          bitlink: "https://bit.ly/abc123",
        }),
      ).path,
      "/v4/bitlinks/bit.ly/abc123",
    );
  });

  it("encodes bitlink path segments but preserves the slash", () => {
    const request = buildRequest(
      bitlyConfig.parse({ resource: "bitlink", operation: "get", bitlink: "bit.ly/a b" }),
    );
    assert.equal(request.path, "/v4/bitlinks/bit.ly/a%20b");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(bitlyConfig.parse({ resource: "bitlink", operation: "create" })),
      /Bitlink create needs a long URL|needs "longUrl"/,
    );
    assert.throws(
      () => buildRequest(bitlyConfig.parse({ resource: "bitlink", operation: "get" })),
      /needs "bitlink"/,
    );
    assert.throws(
      () => buildRequest(bitlyConfig.parse({ resource: "bitlink", operation: "getMany" })),
      /Bitlink list needs a group GUID/,
    );
  });

  it("rejects bitlinks without domain/hash format", () => {
    assert.throws(
      () =>
        buildRequest(
          bitlyConfig.parse({ resource: "bitlink", operation: "get", bitlink: "abc123" }),
        ),
      /domain\/hash format/,
    );
  });
});

describe("bitly network calls", () => {
  it("sends bearer auth and JSON body", async () => {
    const calls = mockFetch([{ body: { id: "bit.ly/abc123", link: "https://bit.ly/abc123" } }]);
    const result = await run({
      resource: "bitlink",
      operation: "create",
      longUrl: "https://example.com/docs",
    });

    assert.equal(calls[0]?.url, "https://api-ssl.bitly.com/v4/bitlinks");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer bitly-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(bodyOf(calls[0]), { long_url: "https://example.com/docs" });
    assert.deepEqual(result, {
      port: "out",
      data: { id: "bit.ly/abc123", link: "https://bit.ly/abc123" },
    });
  });

  it("runs get, update, list, and clicks summary operations", async () => {
    const calls = mockFetch([
      { body: { id: "bit.ly/abc123" } },
      { body: { id: "bit.ly/abc123", title: "Updated" } },
      { body: { links: [{ id: "bit.ly/abc123" }] } },
      { body: { total_clicks: 42, units: -1, unit: "day" } },
    ]);

    assert.deepEqual(
      await run({ resource: "bitlink", operation: "get", bitlink: "bit.ly/abc123" }),
      { port: "out", data: { id: "bit.ly/abc123" } },
    );
    assert.deepEqual(
      await run({
        resource: "bitlink",
        operation: "update",
        bitlink: "bit.ly/abc123",
        title: "Updated",
      }),
      { port: "out", data: { id: "bit.ly/abc123", title: "Updated" } },
    );
    assert.deepEqual(
      await run({
        resource: "bitlink",
        operation: "getMany",
        groupGuid: "Ba1bc23dE4F",
        size: 10,
      }),
      { port: "out", data: { links: [{ id: "bit.ly/abc123" }] } },
    );
    assert.deepEqual(
      await run({
        resource: "bitlink",
        operation: "getClicksSummary",
        bitlink: "bit.ly/abc123",
        unit: "day",
        units: -1,
      }),
      { port: "out", data: { total_clicks: 42, units: -1, unit: "day" } },
    );

    assert.equal(urlOf(calls[0]).pathname, "/v4/bitlinks/bit.ly/abc123");
    assert.equal(calls[1]?.init.method, "PATCH");
    assert.equal(urlOf(calls[2]).pathname, "/v4/groups/Ba1bc23dE4F/bitlinks");
    assert.equal(urlOf(calls[2]).searchParams.get("size"), "10");
    assert.equal(urlOf(calls[2]).searchParams.get("archived"), "off");
    assert.equal(urlOf(calls[3]).pathname, "/v4/bitlinks/bit.ly/abc123/clicks/summary");
    assert.equal(urlOf(calls[3]).searchParams.get("unit"), "day");
    assert.equal(urlOf(calls[3]).searchParams.get("units"), "-1");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({
      resource: "bitlink",
      operation: "update",
      bitlink: "bit.ly/abc123",
      archived: true,
    });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Bitly error shapes and status hints", async () => {
    mockFetch([{ status: 403, body: { message: "FORBIDDEN" } }]);
    await assert.rejects(
      run({ resource: "bitlink", operation: "get", bitlink: "bit.ly/abc123" }),
      /FORBIDDEN.*Bitly denied this action/,
    );

    mockFetch([{ status: 404, body: { message: "NOT_FOUND" } }]);
    await assert.rejects(
      run({ resource: "bitlink", operation: "get", bitlink: "bit.ly/abc123" }),
      /NOT_FOUND.*could not find/,
    );

    mockFetch([{ status: 429, body: { message: "RATE_LIMIT_EXCEEDED" } }]);
    await assert.rejects(
      run({ resource: "bitlink", operation: "get", bitlink: "bit.ly/abc123" }),
      /rate limit/i,
    );
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([{ status: 401, body: { message: "INVALID_ACCESS_TOKEN" } }]);
    await assert.rejects(
      callBitly(access, { method: "GET", path: "/v4/user" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /bitly-secret-token/);
        assert.match(message, /did not accept the access token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "bitlink", operation: "get", bitlink: "bit.ly/abc123" }, null),
      /needs a Bitly access token credential/,
    );
  });
});

describe("bitly error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = bitlyErrorOf("GET /v4/user", 403, { message: "FORBIDDEN" });
    assert.match(error.message, /FORBIDDEN/);
    assert.doesNotMatch(error.message, /bitly-secret-token/);
    assert.equal(error.status, 403);
  });
});
