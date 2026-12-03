// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  BITWARDEN_CREDENTIAL,
  bitwardenAccess,
  bitwardenErrorOf,
  callBitwarden,
  fetchToken,
} from "./api";
import { bitwardenConfig } from "./config";
import { bitwardenCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = {
  clientId: "organization.client-id",
  clientSecret: "super-secret",
  apiBase: "https://api.bitwarden.com",
  identityBase: "https://identity.bitwarden.com",
};
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: BITWARDEN_CREDENTIAL,
  data: { clientId: "organization.client-id", clientSecret: "super-secret" },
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

const _bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const tokenAnswer: Answer = {
  body: { access_token: "bw-token", expires_in: 3600, token_type: "Bearer" },
};

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("bitwarden.api");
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

describe("bitwarden config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      bitwardenConfig.safeParse({ resource: "collection", operation: "delete" }).success,
      false,
    );
    assert.equal(bitwardenConfig.safeParse({ resource: "event", operation: "list" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["bitwarden.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["bitwarden.oauth2"],
    );
  });
});

describe("bitwarden credential", () => {
  it("needs the right type and credentials", () => {
    assert.throws(() => bitwardenAccess(null), /needs a Bitwarden OAuth2 credential/);
    assert.throws(
      () =>
        bitwardenAccess({ type: BITWARDEN_CREDENTIAL, data: { clientId: " ", clientSecret: "x" } }),
      /no "clientId"/,
    );
    assert.throws(
      () =>
        bitwardenAccess({ type: BITWARDEN_CREDENTIAL, data: { clientId: "x", clientSecret: "" } }),
      /no "clientSecret"/,
    );
  });

  it("uses default and custom base URLs", () => {
    assert.deepEqual(bitwardenAccess(credential as never), access);
    assert.deepEqual(
      bitwardenAccess({
        type: BITWARDEN_CREDENTIAL,
        data: {
          clientId: "id",
          clientSecret: "secret",
          apiBaseUrl: "https://vault.example.com/api/",
          identityBaseUrl: "https://vault.example.com/identity/",
        },
      }),
      {
        clientId: "id",
        clientSecret: "secret",
        apiBase: "https://vault.example.com/api",
        identityBase: "https://vault.example.com/identity",
      },
    );
  });

  it("tests the credential by fetching a token", async () => {
    const calls = mockFetch([tokenAnswer]);
    await bitwardenCredential.test?.(credential as never);
    assert.equal(calls[0]?.url, "https://identity.bitwarden.com/connect/token");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0])["content-type"], "application/x-www-form-urlencoded");
    const body = String(calls[0]?.init.body);
    assert.match(body, /grant_type=client_credentials/);
    assert.match(body, /scope=api\.organization/);
    assert.match(body, /client_id=organization\.client-id/);
    assert.match(body, /client_secret=super-secret/);
  });

  it("fails the test with the Bitwarden message", async () => {
    mockFetch([
      { status: 400, body: { error: "invalid_client", error_description: "Invalid client" } },
    ]);
    await assert.rejects(
      Promise.resolve(bitwardenCredential.test?.(credential as never)),
      /Invalid client/,
    );
  });
});

describe("bitwarden requests", () => {
  it("lists collections", () => {
    const request = buildRequest(
      bitwardenConfig.parse({ resource: "collection", operation: "list" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/public/collections", query: undefined });
  });

  it("gets a collection", () => {
    const request = buildRequest(
      bitwardenConfig.parse({ resource: "collection", operation: "get", collectionId: "col-1" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/public/collections/col-1" });
  });

  it("lists members and groups with continuation token", () => {
    assert.deepEqual(
      buildRequest(
        bitwardenConfig.parse({ resource: "member", operation: "list", continuationToken: "next" }),
      ),
      { method: "GET", path: "/public/members", query: { continuationToken: "next" } },
    );
    assert.deepEqual(
      buildRequest(
        bitwardenConfig.parse({ resource: "group", operation: "list", continuationToken: "next" }),
      ),
      { method: "GET", path: "/public/groups", query: { continuationToken: "next" } },
    );
  });

  it("lists events with filters", () => {
    const request = buildRequest(
      bitwardenConfig.parse({
        resource: "event",
        operation: "list",
        start: "2026-01-01T00:00:00.000Z",
        end: "2026-01-31T23:59:59.999Z",
        continuationToken: "next",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/public/events",
      query: {
        start: "2026-01-01T00:00:00.000Z",
        end: "2026-01-31T23:59:59.999Z",
        continuationToken: "next",
      },
    });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      bitwardenConfig.parse({ resource: "collection", operation: "get", collectionId: "a/b" }),
    );
    assert.equal(request.path, "/public/collections/a%2Fb");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(bitwardenConfig.parse({ resource: "collection", operation: "get" })),
      /needs "collectionId"/,
    );
  });
});

describe("bitwarden network calls", () => {
  it("fetches a token and calls the API", async () => {
    const calls = mockFetch([
      tokenAnswer,
      { body: { object: "list", data: [], continuationToken: null } },
    ]);
    const result = await run({ resource: "collection", operation: "list" });

    assert.equal(calls[0]?.url, "https://identity.bitwarden.com/connect/token");
    assert.equal(calls[1]?.url, "https://api.bitwarden.com/public/collections");
    assert.equal(calls[1]?.init.method, "GET");
    assert.equal(headersOf(calls[1]).authorization, "Bearer bw-token");
    assert.equal(headersOf(calls[1]).accept, "application/json");
    assert.deepEqual(result, {
      port: "out",
      data: { object: "list", data: [], continuationToken: null },
    });
  });

  it("runs get collection, list members, list groups, and list events", async () => {
    const calls = mockFetch([
      tokenAnswer,
      { body: { object: "collection", id: "col-1" } },
      tokenAnswer,
      { body: { object: "list", data: [{ id: "m-1" }] } },
      tokenAnswer,
      { body: { object: "list", data: [{ id: "g-1" }] } },
      tokenAnswer,
      { body: { object: "list", data: [{ type: 1000 }] } },
    ]);

    assert.deepEqual(
      await run({ resource: "collection", operation: "get", collectionId: "col-1" }),
      {
        port: "out",
        data: { object: "collection", id: "col-1" },
      },
    );
    assert.deepEqual(await run({ resource: "member", operation: "list" }), {
      port: "out",
      data: { object: "list", data: [{ id: "m-1" }] },
    });
    assert.deepEqual(await run({ resource: "group", operation: "list" }), {
      port: "out",
      data: { object: "list", data: [{ id: "g-1" }] },
    });
    assert.deepEqual(
      await run({
        resource: "event",
        operation: "list",
        start: "2026-01-01T00:00:00.000Z",
        end: "2026-01-02T00:00:00.000Z",
      }),
      { port: "out", data: { object: "list", data: [{ type: 1000 }] } },
    );

    assert.equal(urlOf(calls[1]).pathname, "/public/collections/col-1");
    assert.equal(urlOf(calls[3]).pathname, "/public/members");
    assert.equal(urlOf(calls[5]).pathname, "/public/groups");
    assert.equal(urlOf(calls[7]).pathname, "/public/events");
    assert.equal(urlOf(calls[7]).searchParams.get("start"), "2026-01-01T00:00:00.000Z");
    assert.equal(urlOf(calls[7]).searchParams.get("end"), "2026-01-02T00:00:00.000Z");
  });

  it("uses custom base URLs", async () => {
    const calls = mockFetch([tokenAnswer, { body: { object: "list", data: [] } }]);
    const custom: Cred = {
      type: BITWARDEN_CREDENTIAL,
      data: {
        clientId: "organization.client-id",
        clientSecret: "super-secret",
        apiBaseUrl: "https://vault.example.com/api/",
        identityBaseUrl: "https://vault.example.com/identity/",
      },
    };

    await run({ resource: "collection", operation: "list" }, custom);

    assert.equal(calls[0]?.url, "https://vault.example.com/identity/connect/token");
    assert.equal(calls[1]?.url, "https://vault.example.com/api/public/collections");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([tokenAnswer, { status: 204 }]);
    const result = await callBitwarden(
      access,
      { method: "GET", path: "/public/collections" },
      options,
    );
    assert.equal(result, null);
  });

  it("maps Bitwarden error shapes and status hints", async () => {
    mockFetch([tokenAnswer, { status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(
      run({ resource: "collection", operation: "list" }),
      /did not accept the access token/,
    );

    mockFetch([tokenAnswer, { status: 403, body: { message: "Forbidden" } }]);
    await assert.rejects(run({ resource: "collection", operation: "list" }), /may lack access/);

    mockFetch([tokenAnswer, { status: 429, body: { message: "Too many requests" } }]);
    await assert.rejects(run({ resource: "collection", operation: "list" }), /rate limit reached/i);
  });

  it("never leaks secrets in errors", async () => {
    mockFetch([{ status: 400, body: { error_description: "invalid_client" } }]);
    await assert.rejects(fetchToken(access, options), (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      assert.doesNotMatch(message, /super-secret/);
      assert.doesNotMatch(message, /bw-token/);
      return true;
    });

    mockFetch([tokenAnswer, { status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(run({ resource: "collection", operation: "list" }), (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      assert.doesNotMatch(message, /super-secret/);
      assert.doesNotMatch(message, /bw-token/);
      return true;
    });
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "collection", operation: "list" }, null),
      /needs a Bitwarden OAuth2 credential/,
    );
  });
});

describe("bitwarden error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = bitwardenErrorOf("GET /public/collections", 403, { message: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /super-secret/);
    assert.equal(error.status, 403);
  });
});
