// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callMatrix, MATRIX_CREDENTIAL, matrixAccess, matrixErrorOf } from "./api";
import { matrixConfig } from "./config";
import { matrixCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { homeserverUrl: "https://matrix.example.com", accessToken: "mx-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: MATRIX_CREDENTIAL,
  data: { homeserverUrl: "https://matrix.example.com", accessToken: "mx-secret-token" },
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
  const definition = def("matrix.api");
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

describe("matrix config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(matrixConfig.safeParse({ resource: "message", operation: "join" }).success, false);
    assert.equal(
      matrixConfig.safeParse({ resource: "room", operation: "listJoined" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["matrix.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["matrix.accessToken"],
    );
  });

  it("requires text for message send and valid JSON object for event send", () => {
    assert.equal(
      matrixConfig.safeParse({ resource: "message", operation: "send", roomId: "!r:x", text: " " })
        .success,
      false,
    );
    assert.equal(
      matrixConfig.safeParse({
        resource: "event",
        operation: "send",
        roomId: "!r:x",
        eventType: "m.room.message",
        content: "[]",
      }).success,
      false,
    );
    assert.equal(
      matrixConfig.safeParse({
        resource: "event",
        operation: "send",
        roomId: "!r:x",
        eventType: "m.room.message",
        content: '{"x":1}',
      }).success,
      true,
    );
  });
});

describe("matrix credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => matrixAccess(null), /needs a Matrix access token credential/);
    assert.throws(
      () =>
        matrixAccess({
          type: MATRIX_CREDENTIAL,
          data: { homeserverUrl: "https://matrix.example.com", accessToken: " " },
        }),
      /no "accessToken"/,
    );
    assert.throws(
      () =>
        matrixAccess({ type: MATRIX_CREDENTIAL, data: { homeserverUrl: "", accessToken: "x" } }),
      /no "homeserverUrl"/,
    );
  });

  it("normalizes the homeserver URL", () => {
    const resolved = matrixAccess({
      type: MATRIX_CREDENTIAL,
      data: { homeserverUrl: "https://matrix.example.com///", accessToken: "tok" },
    });
    assert.deepEqual(resolved, { homeserverUrl: "https://matrix.example.com", accessToken: "tok" });
  });

  it("tests the token with whoami", async () => {
    const calls = mockFetch([{ body: { user_id: "@a:example.com" } }]);
    await matrixCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/_matrix/client/v3/account/whoami");
    assert.equal(headersOf(calls[0]).authorization, "Bearer mx-secret-token");
  });

  it("fails the test with the Matrix message", async () => {
    mockFetch([{ status: 401, body: { errcode: "M_UNKNOWN_TOKEN", error: "Invalid token" } }]);
    await assert.rejects(
      Promise.resolve(matrixCredential.test?.(credential as never)),
      /Invalid token.*did not accept the access token/,
    );
  });
});

describe("matrix requests", () => {
  it("builds a send message request", () => {
    const request = buildRequest(
      matrixConfig.parse({
        resource: "message",
        operation: "send",
        roomId: "!room:example.com",
        text: "Hello",
        msgtype: "m.text",
      }),
    );
    assert.equal(request.method, "PUT");
    assert.match(
      request.path,
      /^\/_matrix\/client\/v3\/rooms\/!room%3Aexample\.com\/send\/m\.room\.message\/.+/,
    );
    assert.deepEqual(request.body, { msgtype: "m.text", body: "Hello" });
  });

  it("builds a send event request", () => {
    const request = buildRequest(
      matrixConfig.parse({
        resource: "event",
        operation: "send",
        roomId: "!room:example.com",
        eventType: "m.reaction",
        content: '{"m.relates_to":{"rel_type":"m.annotation"}}',
      }),
    );
    assert.equal(request.method, "PUT");
    assert.match(
      request.path,
      /^\/_matrix\/client\/v3\/rooms\/!room%3Aexample\.com\/send\/m\.reaction\/.+/,
    );
    assert.deepEqual(request.body, { "m.relates_to": { rel_type: "m.annotation" } });
  });

  it("builds room state requests", () => {
    const all = buildRequest(
      matrixConfig.parse({ resource: "room", operation: "getState", roomId: "!room:example.com" }),
    );
    assert.deepEqual(all, {
      method: "GET",
      path: "/_matrix/client/v3/rooms/!room%3Aexample.com/state",
    });

    const typed = buildRequest(
      matrixConfig.parse({
        resource: "room",
        operation: "getState",
        roomId: "!room:example.com",
        stateEventType: "m.room.name",
        stateKey: "",
      }),
    );
    assert.deepEqual(typed, {
      method: "GET",
      path: "/_matrix/client/v3/rooms/!room%3Aexample.com/state/m.room.name/",
    });
  });

  it("rejects a state key without a state event type", () => {
    assert.throws(
      () =>
        buildRequest(
          matrixConfig.parse({
            resource: "room",
            operation: "getState",
            roomId: "!room:example.com",
            stateKey: "abc",
          }),
        ),
      /needs "stateEventType" when "stateKey" is set/,
    );
  });

  it("builds join, leave, and list joined requests", () => {
    assert.deepEqual(
      buildRequest(
        matrixConfig.parse({
          resource: "room",
          operation: "join",
          roomIdOrAlias: "#room:example.com",
        }),
      ),
      {
        method: "POST",
        path: "/_matrix/client/v3/join/%23room%3Aexample.com",
        body: {},
      },
    );
    assert.deepEqual(
      buildRequest(
        matrixConfig.parse({ resource: "room", operation: "leave", roomId: "!room:example.com" }),
      ),
      {
        method: "POST",
        path: "/_matrix/client/v3/rooms/!room%3Aexample.com/leave",
        body: {},
      },
    );
    assert.deepEqual(
      buildRequest(matrixConfig.parse({ resource: "room", operation: "listJoined" })),
      { method: "GET", path: "/_matrix/client/v3/joined_rooms" },
    );
  });

  it("encodes path params", () => {
    const request = buildRequest(
      matrixConfig.parse({
        resource: "room",
        operation: "join",
        roomIdOrAlias: "#a/b:c",
      }),
    );
    assert.equal(request.path, "/_matrix/client/v3/join/%23a%2Fb%3Ac");
  });

  it("fails for missing required fields and invalid content", () => {
    assert.throws(
      () =>
        buildRequest(
          matrixConfig.parse({ resource: "message", operation: "send", roomId: "!r:x", text: "" }),
        ),
      /needs text|text/i,
    );
    assert.throws(
      () =>
        buildRequest(
          matrixConfig.parse({
            resource: "event",
            operation: "send",
            roomId: "!r:x",
            eventType: "m.room.message",
            content: "not json",
          }),
        ),
      /valid JSON|needs "content"/,
    );
  });
});

describe("matrix network calls", () => {
  it("sends auth header and JSON body", async () => {
    const calls = mockFetch([{ body: { event_id: "$ev" } }]);
    const result = await run({
      resource: "message",
      operation: "send",
      roomId: "!room:example.com",
      text: "Hello",
      msgtype: "m.text",
    });

    assert.match(
      String(calls[0]?.url),
      /https:\/\/matrix\.example\.com\/_matrix\/client\/v3\/rooms\//,
    );
    assert.equal(calls[0]?.init.method, "PUT");
    assert.equal(headersOf(calls[0]).authorization, "Bearer mx-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(bodyOf(calls[0]), { msgtype: "m.text", body: "Hello" });
    assert.deepEqual(result, { port: "out", data: { event_id: "$ev" } });
  });

  it("runs event, state, join, leave, and list joined operations", async () => {
    const calls = mockFetch([
      { body: { event_id: "$ev2" } },
      { body: [{ type: "m.room.name" }] },
      { body: { room_id: "!room:example.com" } },
      { body: {} },
      { body: { joined_rooms: ["!room:example.com"] } },
    ]);

    assert.deepEqual(
      await run({
        resource: "event",
        operation: "send",
        roomId: "!room:example.com",
        eventType: "m.room.message",
        content: '{"msgtype":"m.text","body":"Hi"}',
      }),
      { port: "out", data: { event_id: "$ev2" } },
    );
    assert.deepEqual(
      await run({ resource: "room", operation: "getState", roomId: "!room:example.com" }),
      { port: "out", data: { value: [{ type: "m.room.name" }] } },
    );
    assert.deepEqual(
      await run({ resource: "room", operation: "join", roomIdOrAlias: "#room:example.com" }),
      { port: "out", data: { room_id: "!room:example.com" } },
    );
    assert.deepEqual(
      await run({ resource: "room", operation: "leave", roomId: "!room:example.com" }),
      {
        port: "out",
        data: {},
      },
    );
    assert.deepEqual(await run({ resource: "room", operation: "listJoined" }), {
      port: "out",
      data: { joined_rooms: ["!room:example.com"] },
    });

    assert.match(urlOf(calls[0]).pathname, /\/send\/m\.room\.message\//);
    assert.equal(urlOf(calls[1]).pathname, "/_matrix/client/v3/rooms/!room%3Aexample.com/state");
    assert.equal(urlOf(calls[2]).pathname, "/_matrix/client/v3/join/%23room%3Aexample.com");
    assert.equal(urlOf(calls[3]).pathname, "/_matrix/client/v3/rooms/!room%3Aexample.com/leave");
    assert.equal(urlOf(calls[4]).pathname, "/_matrix/client/v3/joined_rooms");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "room", operation: "leave", roomId: "!room:example.com" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Matrix error shapes and status hints", async () => {
    mockFetch([{ status: 401, body: { errcode: "M_UNKNOWN_TOKEN", error: "Invalid token" } }]);
    await assert.rejects(
      run({ resource: "room", operation: "listJoined" }),
      /Invalid token.*did not accept the access token/,
    );

    mockFetch([{ status: 403, body: { errcode: "M_FORBIDDEN", error: "Forbidden" } }]);
    await assert.rejects(
      run({ resource: "room", operation: "join", roomIdOrAlias: "!room:example.com" }),
      /Forbidden.*may lack permission/,
    );

    mockFetch([{ status: 429, body: { errcode: "M_LIMIT_EXCEEDED", error: "Too many requests" } }]);
    await assert.rejects(run({ resource: "room", operation: "listJoined" }), /rate limit reached/i);
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([{ status: 401, body: { error: "Unauthorized" } }]);
    await assert.rejects(
      callMatrix(access, { method: "GET", path: "/_matrix/client/v3/account/whoami" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /mx-secret-token/);
        assert.match(message, /did not accept the access token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "room", operation: "listJoined" }, null),
      /needs a Matrix access token credential/,
    );
  });
});

describe("matrix error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = matrixErrorOf("GET /_matrix/client/v3/account/whoami", 403, {
      error: "Forbidden",
    });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /mx-secret-token/);
    assert.equal(error.status, 403);
  });
});
