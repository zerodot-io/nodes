// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callTrello, TRELLO_CREDENTIAL, trelloAccess, trelloErrorOf } from "./api";
import { trelloConfig } from "./config";
import { trelloCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { apiKey: "trello-key", apiToken: "trello-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: TRELLO_CREDENTIAL,
  data: { apiKey: "trello-key", apiToken: "trello-secret-token" },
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
  const definition = def("trello.api");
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

describe("trello config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(trelloConfig.safeParse({ resource: "card", operation: "getAll" }).success, false);
    assert.equal(trelloConfig.safeParse({ resource: "board", operation: "getAll" }).success, true);
  });

  it("requires card create fields", () => {
    assert.equal(
      trelloConfig.safeParse({ resource: "card", operation: "create", listId: "l1" }).success,
      false,
    );
    assert.equal(
      trelloConfig.safeParse({ resource: "card", operation: "create", name: "Ship it" }).success,
      false,
    );
    assert.equal(
      trelloConfig.safeParse({
        resource: "card",
        operation: "create",
        listId: "l1",
        name: "Ship it",
      }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["trello.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["trello.apiKeyToken"],
    );
  });
});

describe("trello credential", () => {
  it("needs the right type and credentials", () => {
    assert.throws(() => trelloAccess(null), /needs a Trello API key and token credential/);
    assert.throws(
      () =>
        trelloAccess({
          type: TRELLO_CREDENTIAL,
          data: { apiKey: " ", apiToken: "token" },
        }),
      /no "apiKey"/,
    );
    assert.throws(
      () =>
        trelloAccess({
          type: TRELLO_CREDENTIAL,
          data: { apiKey: "key", apiToken: " " },
        }),
      /no "apiToken"/,
    );
  });

  it("tests the credential with the current member endpoint", async () => {
    const calls = mockFetch([{ body: { id: "member1" } }]);
    await trelloCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/1/members/me");
    assert.equal(urlOf(calls[0]).searchParams.get("key"), null);
    assert.equal(urlOf(calls[0]).searchParams.get("token"), null);
    assert.equal(
      headersOf(calls[0]).authorization,
      'OAuth oauth_consumer_key="trello-key", oauth_token="trello-secret-token"',
    );
  });

  it("fails the test with the Trello message", async () => {
    mockFetch([{ status: 401, body: "invalid key" }]);
    await assert.rejects(
      Promise.resolve(trelloCredential.test?.(credential as never)),
      /invalid key.*did not accept the API key or token/,
    );
  });
});

describe("trello requests", () => {
  it("creates a card", () => {
    const request = buildRequest(
      trelloConfig.parse({
        resource: "card",
        operation: "create",
        listId: "list1",
        name: "Ship it",
        desc: "Details",
        due: "2026-12-31T12:00:00.000Z",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/1/cards",
      body: {
        idList: "list1",
        name: "Ship it",
        desc: "Details",
        due: "2026-12-31T12:00:00.000Z",
      },
    });
  });

  it("gets a card", () => {
    const request = buildRequest(
      trelloConfig.parse({ resource: "card", operation: "get", cardId: "card1" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/1/cards/card1" });
  });

  it("updates a card", () => {
    const request = buildRequest(
      trelloConfig.parse({
        resource: "card",
        operation: "update",
        cardId: "card1",
        name: "Updated",
        desc: "New desc",
        listId: "list2",
        closed: true,
        due: "2027-01-01T00:00:00.000Z",
      }),
    );
    assert.deepEqual(request, {
      method: "PUT",
      path: "/1/cards/card1",
      body: {
        name: "Updated",
        desc: "New desc",
        idList: "list2",
        closed: true,
        due: "2027-01-01T00:00:00.000Z",
      },
    });
  });

  it("deletes a card", () => {
    const request = buildRequest(
      trelloConfig.parse({ resource: "card", operation: "delete", cardId: "card1" }),
    );
    assert.deepEqual(request, { method: "DELETE", path: "/1/cards/card1" });
  });

  it("gets lists on a board", () => {
    const request = buildRequest(
      trelloConfig.parse({ resource: "list", operation: "getAll", boardId: "board1" }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/1/boards/board1/lists",
      query: { filter: "open" },
    });
  });

  it("gets boards for a member", () => {
    const request = buildRequest(
      trelloConfig.parse({ resource: "board", operation: "getAll", member: "me" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/1/members/me/boards" });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      trelloConfig.parse({ resource: "card", operation: "get", cardId: "a/b" }),
    );
    assert.equal(request.path, "/1/cards/a%2Fb");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () =>
        buildRequest(
          trelloConfig.parse({ resource: "card", operation: "create", listId: "list1" }),
        ),
      /Card create needs a name|needs "name"/,
    );
    assert.throws(
      () => buildRequest(trelloConfig.parse({ resource: "card", operation: "get" })),
      /needs "cardId"/,
    );
    assert.throws(
      () => buildRequest(trelloConfig.parse({ resource: "list", operation: "getAll" })),
      /needs "boardId"/,
    );
  });
});

describe("trello network calls", () => {
  it("sends the auth in the Authorization header and a JSON body", async () => {
    const calls = mockFetch([{ body: { id: "card1", name: "Ship it" } }]);
    const result = await run({
      resource: "card",
      operation: "create",
      listId: "list1",
      name: "Ship it",
    });

    const url = urlOf(calls[0]);
    assert.equal(url.origin + url.pathname, "https://api.trello.com/1/cards");
    assert.equal(url.searchParams.get("key"), null);
    assert.equal(url.searchParams.get("token"), null);
    assert.equal(
      headersOf(calls[0]).authorization,
      'OAuth oauth_consumer_key="trello-key", oauth_token="trello-secret-token"',
    );
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(bodyOf(calls[0]), { idList: "list1", name: "Ship it" });
    assert.deepEqual(result, { port: "out", data: { id: "card1", name: "Ship it" } });
  });

  it("runs get, update, and delete card operations", async () => {
    const calls = mockFetch([
      { body: { id: "card1" } },
      { body: { id: "card1", name: "Updated" } },
      { body: {} },
    ]);

    assert.deepEqual(await run({ resource: "card", operation: "get", cardId: "card1" }), {
      port: "out",
      data: { id: "card1" },
    });
    assert.deepEqual(
      await run({ resource: "card", operation: "update", cardId: "card1", name: "Updated" }),
      { port: "out", data: { id: "card1", name: "Updated" } },
    );
    assert.deepEqual(await run({ resource: "card", operation: "delete", cardId: "card1" }), {
      port: "out",
      data: {},
    });

    assert.equal(urlOf(calls[0]).pathname, "/1/cards/card1");
    assert.equal(calls[1]?.init.method, "PUT");
    assert.deepEqual(bodyOf(calls[1]), { name: "Updated" });
    assert.equal(calls[2]?.init.method, "DELETE");
  });

  it("runs list and board operations", async () => {
    const calls = mockFetch([{ body: [{ id: "list1" }] }, { body: [{ id: "board1" }] }]);

    assert.deepEqual(await run({ resource: "list", operation: "getAll", boardId: "board1" }), {
      port: "out",
      data: { value: [{ id: "list1" }] },
    });
    assert.deepEqual(await run({ resource: "board", operation: "getAll", member: "me" }), {
      port: "out",
      data: { value: [{ id: "board1" }] },
    });

    assert.equal(urlOf(calls[0]).pathname, "/1/boards/board1/lists");
    assert.equal(urlOf(calls[0]).searchParams.get("filter"), "open");
    assert.equal(urlOf(calls[1]).pathname, "/1/members/me/boards");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "card", operation: "delete", cardId: "card1" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Trello error shapes and status hints", async () => {
    mockFetch([{ status: 401, body: "invalid key" }]);
    await assert.rejects(
      run({ resource: "card", operation: "get", cardId: "card1" }),
      /invalid key.*did not accept the API key or token/,
    );

    mockFetch([{ status: 403, body: { message: "unauthorized board access" } }]);
    await assert.rejects(
      run({ resource: "list", operation: "getAll", boardId: "board1" }),
      /unauthorized board access.*may lack access/,
    );

    mockFetch([{ status: 429, body: "API rate limit exceeded" }]);
    await assert.rejects(
      run({ resource: "card", operation: "get", cardId: "card1" }),
      /rate limit/i,
    );
  });

  it("never leaks the API key or token in errors", async () => {
    mockFetch([{ status: 401, body: "invalid key" }]);
    await assert.rejects(
      callTrello(access, { method: "GET", path: "/1/members/me" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /trello-key/);
        assert.doesNotMatch(message, /trello-secret-token/);
        assert.match(message, /did not accept the API key or token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "card", operation: "get", cardId: "card1" }, null),
      /needs a Trello API key and token credential/,
    );
  });
});

describe("trello error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = trelloErrorOf("GET /1/members/me", 403, { message: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /trello-key/);
    assert.doesNotMatch(error.message, /trello-secret-token/);
    assert.equal(error.status, 403);
  });
});
