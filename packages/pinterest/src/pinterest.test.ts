// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callPinterest, PINTEREST_CREDENTIAL, pinterestAccess, pinterestErrorOf } from "./api";
import { pinterestConfig } from "./config";
import { pinterestCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { accessToken: "pin-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: PINTEREST_CREDENTIAL, data: { accessToken: "pin-secret-token" } };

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
  const definition = def("pinterest.api");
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

describe("pinterest config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(pinterestConfig.safeParse({ resource: "pin", operation: "list" }).success, false);
    assert.equal(pinterestConfig.safeParse({ resource: "board", operation: "list" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["pinterest.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["pinterest.accessToken"],
    );
  });
});

describe("pinterest credential", () => {
  it("needs the right type and a token", () => {
    assert.throws(() => pinterestAccess(null), /needs a Pinterest access token credential/);
    assert.throws(
      () => pinterestAccess({ type: PINTEREST_CREDENTIAL, data: { accessToken: " " } }),
      /no "accessToken"/,
    );
  });

  it("tests the token with the user account endpoint", async () => {
    const calls = mockFetch([{ body: { username: "tester" } }]);
    await pinterestCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v5/user_account");
    assert.equal(headersOf(calls[0]).authorization, "Bearer pin-secret-token");
  });

  it("fails the test with the Pinterest message", async () => {
    mockFetch([{ status: 401, body: { message: "Authentication failed" } }]);
    await assert.rejects(
      Promise.resolve(pinterestCredential.test?.(credential as never)),
      /Authentication failed.*did not accept the access token/,
    );
  });
});

describe("pinterest requests", () => {
  it("creates a pin", () => {
    const request = buildRequest(
      pinterestConfig.parse({
        resource: "pin",
        operation: "create",
        boardId: "board-1",
        imageUrl: "https://example.com/image.jpg",
        title: "Hello",
        description: "Desc",
        link: "https://example.com",
        altText: "Alt",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/pins",
      body: {
        board_id: "board-1",
        media_source: { source_type: "image_url", url: "https://example.com/image.jpg" },
        title: "Hello",
        description: "Desc",
        link: "https://example.com",
        alt_text: "Alt",
      },
    });
  });

  it("creates a pin with only required fields", () => {
    const request = buildRequest(
      pinterestConfig.parse({
        resource: "pin",
        operation: "create",
        boardId: "board-1",
        imageUrl: "https://example.com/image.jpg",
      }),
    );
    assert.deepEqual(request.body, {
      board_id: "board-1",
      media_source: { source_type: "image_url", url: "https://example.com/image.jpg" },
    });
  });

  it("gets a pin", () => {
    const request = buildRequest(
      pinterestConfig.parse({ resource: "pin", operation: "get", pinId: "pin-1" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/pins/pin-1" });
  });

  it("deletes a pin", () => {
    const request = buildRequest(
      pinterestConfig.parse({ resource: "pin", operation: "delete", pinId: "pin-1" }),
    );
    assert.deepEqual(request, { method: "DELETE", path: "/pins/pin-1" });
  });

  it("lists boards", () => {
    const request = buildRequest(
      pinterestConfig.parse({
        resource: "board",
        operation: "list",
        pageSize: 10,
        bookmark: "next-bookmark",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/boards",
      query: { page_size: 10, bookmark: "next-bookmark" },
    });
  });

  it("gets a board", () => {
    const request = buildRequest(
      pinterestConfig.parse({ resource: "board", operation: "get", boardId: "board-1" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/boards/board-1" });
  });

  it("gets the current user", () => {
    const request = buildRequest(pinterestConfig.parse({ resource: "user", operation: "getMe" }));
    assert.deepEqual(request, { method: "GET", path: "/user_account" });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      pinterestConfig.parse({ resource: "pin", operation: "get", pinId: "a/b" }),
    );
    assert.equal(request.path, "/pins/a%2Fb");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(pinterestConfig.parse({ resource: "pin", operation: "create" })),
      /needs "boardId"/,
    );
    assert.throws(
      () =>
        buildRequest(
          pinterestConfig.parse({ resource: "pin", operation: "create", boardId: "board-1" }),
        ),
      /needs "imageUrl"/,
    );
    assert.throws(
      () => buildRequest(pinterestConfig.parse({ resource: "pin", operation: "get" })),
      /needs "pinId"/,
    );
    assert.throws(
      () => buildRequest(pinterestConfig.parse({ resource: "board", operation: "get" })),
      /needs "boardId"/,
    );
  });
});

describe("pinterest network calls", () => {
  it("sends bearer auth and JSON body", async () => {
    const calls = mockFetch([{ body: { id: "pin-1" } }]);
    const result = await run({
      resource: "pin",
      operation: "create",
      boardId: "board-1",
      imageUrl: "https://example.com/image.jpg",
    });
    assert.equal(calls[0]?.url, "https://api.pinterest.com/v5/pins");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer pin-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), {
      board_id: "board-1",
      media_source: { source_type: "image_url", url: "https://example.com/image.jpg" },
    });
    assert.deepEqual(result, { port: "out", data: { id: "pin-1" } });
  });

  it("runs get, delete, board and user operations", async () => {
    const calls = mockFetch([
      { body: { id: "pin-1" } },
      { body: {} },
      { body: { items: [{ id: "board-1" }], bookmark: "next" } },
      { body: { id: "board-1", name: "Board" } },
      { body: { username: "tester" } },
    ]);

    assert.deepEqual(await run({ resource: "pin", operation: "get", pinId: "pin-1" }), {
      port: "out",
      data: { id: "pin-1" },
    });
    assert.deepEqual(await run({ resource: "pin", operation: "delete", pinId: "pin-1" }), {
      port: "out",
      data: {},
    });
    assert.deepEqual(await run({ resource: "board", operation: "list", pageSize: 25 }), {
      port: "out",
      data: { items: [{ id: "board-1" }], bookmark: "next" },
    });
    assert.deepEqual(await run({ resource: "board", operation: "get", boardId: "board-1" }), {
      port: "out",
      data: { id: "board-1", name: "Board" },
    });
    assert.deepEqual(await run({ resource: "user", operation: "getMe" }), {
      port: "out",
      data: { username: "tester" },
    });

    assert.equal(urlOf(calls[0]).pathname, "/v5/pins/pin-1");
    assert.equal(calls[1]?.init.method, "DELETE");
    assert.equal(urlOf(calls[2]).pathname, "/v5/boards");
    assert.equal(urlOf(calls[2]).searchParams.get("page_size"), "25");
    assert.equal(urlOf(calls[3]).pathname, "/v5/boards/board-1");
    assert.equal(urlOf(calls[4]).pathname, "/v5/user_account");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "pin", operation: "delete", pinId: "pin-1" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Pinterest error shapes and status hints", async () => {
    mockFetch([{ status: 400, body: { message: "Invalid board_id" } }]);
    await assert.rejects(
      run({
        resource: "pin",
        operation: "create",
        boardId: "bad",
        imageUrl: "https://x.com/a.jpg",
      }),
      /Invalid board_id/,
    );

    mockFetch([{ status: 403, body: { message: "Insufficient scopes" } }]);
    await assert.rejects(
      run({ resource: "user", operation: "getMe" }),
      /Insufficient scopes.*may lack the required scopes/,
    );

    mockFetch([{ status: 429, body: { message: "Too many requests" } }]);
    await assert.rejects(run({ resource: "user", operation: "getMe" }), /rate limit reached/i);
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([{ status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(
      callPinterest(access, { method: "GET", path: "/user_account" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /pin-secret-token/);
        assert.match(message, /did not accept the access token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "user", operation: "getMe" }, null),
      /needs a Pinterest access token credential/,
    );
  });
});

describe("pinterest error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = pinterestErrorOf("GET /user_account", 403, { message: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /pin-secret-token/);
    assert.equal(error.status, 403);
  });
});
