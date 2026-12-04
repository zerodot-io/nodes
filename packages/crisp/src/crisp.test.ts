// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { CRISP_CREDENTIAL, callCrisp, crispAccess, crispErrorOf } from "./api";
import { crispConfig } from "./config";
import { crispCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest, resolveWebsiteId } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = {
  baseUrl: "https://api.crisp.chat/v1",
  identifier: "id-123",
  key: "secret-key",
  tier: "plugin" as const,
  websiteId: "site-1",
};
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: CRISP_CREDENTIAL,
  data: { tier: "plugin", identifier: "id-123", key: "secret-key", websiteId: "site-1" },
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

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("crisp.api");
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

describe("crisp config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      crispConfig.safeParse({ resource: "conversation", operation: "send" }).success,
      false,
    );
    assert.equal(
      crispConfig.safeParse({
        resource: "message",
        operation: "send",
        sessionId: "s1",
        content: "hi",
      }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["crisp.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["crisp.api"],
    );
  });
});

describe("crisp credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => crispAccess(null), /needs a Crisp credential/);
    assert.throws(
      () => crispAccess({ type: CRISP_CREDENTIAL, data: { identifier: " ", key: "k" } }),
      /no "identifier"/,
    );
    assert.throws(
      () => crispAccess({ type: CRISP_CREDENTIAL, data: { identifier: "i", key: "" } }),
      /no "key"/,
    );
  });

  it("tests the website when websiteId is present", async () => {
    const calls = mockFetch([
      { body: { error: false, reason: "resolved", data: { id: "site-1" } } },
    ]);
    await crispCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v1/website/site-1");
    assert.equal(
      headersOf(calls[0]).authorization,
      `Basic ${Buffer.from("id-123:secret-key").toString("base64")}`,
    );
    assert.equal(headersOf(calls[0])["X-Crisp-Tier"], "plugin");
  });

  it("tests the user account when websiteId is missing", async () => {
    const calls = mockFetch([{ body: { error: false, reason: "resolved", data: {} } }]);
    await crispCredential.test?.({
      type: CRISP_CREDENTIAL,
      data: { tier: "website", identifier: "id-123", key: "secret-key" },
    } as never);
    assert.equal(urlOf(calls[0]).pathname, "/v1/user/account");
    assert.equal(headersOf(calls[0])["X-Crisp-Tier"], "website");
  });

  it("fails the test with the Crisp message and never leaks the key", async () => {
    mockFetch([{ status: 401, body: { error: true, reason: "invalid_login", data: {} } }]);
    await assert.rejects(
      Promise.resolve(crispCredential.test?.(credential as never)),
      (error: unknown) => {
        assert.match(String((error as Error).message), /invalid_login/);
        assert.match(String((error as Error).message), /did not accept the credentials/);
        assert.doesNotMatch(String((error as Error).message), /secret-key/);
        return true;
      },
    );
  });
});

describe("crisp requests", () => {
  it("resolves websiteId from config or credential", () => {
    const config = crispConfig.parse({ resource: "conversation", operation: "list" });
    assert.equal(resolveWebsiteId(access, config), "site-1");
    assert.equal(
      resolveWebsiteId(
        { ...access, websiteId: undefined },
        crispConfig.parse({ ...config, websiteId: "site-2" }),
      ),
      "site-2",
    );
    assert.throws(
      () => resolveWebsiteId({ ...access, websiteId: undefined }, config),
      /needs "websiteId"/,
    );
  });

  it("lists conversations", () => {
    const request = buildRequest(
      access,
      crispConfig.parse({ resource: "conversation", operation: "list", pageNumber: 2 }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/website/site-1/conversations/2",
    });
  });

  it("creates a conversation", () => {
    const request = buildRequest(
      access,
      crispConfig.parse({ resource: "conversation", operation: "create" }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/website/site-1/conversation",
    });
  });

  it("gets a conversation", () => {
    const request = buildRequest(
      access,
      crispConfig.parse({ resource: "conversation", operation: "get", sessionId: "sess_1" }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/website/site-1/conversation/sess_1",
    });
  });

  it("changes conversation state", () => {
    const request = buildRequest(
      access,
      crispConfig.parse({
        resource: "conversation",
        operation: "changeState",
        sessionId: "sess_1",
        state: "resolved",
      }),
    );
    assert.deepEqual(request, {
      method: "PATCH",
      path: "/website/site-1/conversation/sess_1/state",
      body: { state: "resolved" },
    });
  });

  it("sends a message", () => {
    const request = buildRequest(
      access,
      crispConfig.parse({
        resource: "message",
        operation: "send",
        sessionId: "sess_1",
        messageType: "text",
        from: "operator",
        origin: "chat",
        content: "Hello",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/website/site-1/conversation/sess_1/message",
      body: { type: "text", from: "operator", origin: "chat", content: "Hello" },
    });
  });

  it("gets messages", () => {
    const request = buildRequest(
      access,
      crispConfig.parse({ resource: "message", operation: "getMessages", sessionId: "sess_1" }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/website/site-1/conversation/sess_1/messages",
    });
  });

  it("gets a people profile", () => {
    const request = buildRequest(
      access,
      crispConfig.parse({ resource: "people", operation: "getProfile", peopleId: "people_1" }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/website/site-1/people/profile/people_1",
    });
  });

  it("creates a people profile", () => {
    const request = buildRequest(
      access,
      crispConfig.parse({
        resource: "people",
        operation: "createProfile",
        email: "a@example.com",
        nickname: "Alice",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/website/site-1/people/profile",
      body: { email: "a@example.com", person: { nickname: "Alice" } },
    });
  });

  it("needs an email and a nickname to create a people profile", () => {
    assert.throws(
      () =>
        buildRequest(
          access,
          crispConfig.parse({ resource: "people", operation: "createProfile", nickname: "Alice" }),
        ),
      /needs "email"/,
    );
    assert.throws(
      () =>
        buildRequest(
          access,
          crispConfig.parse({
            resource: "people",
            operation: "createProfile",
            email: "a@example.com",
          }),
        ),
      /needs "nickname"/,
    );
  });

  it("needs an email or a nickname to update a people profile", () => {
    assert.throws(
      () =>
        buildRequest(
          access,
          crispConfig.parse({ resource: "people", operation: "updateProfile", peopleId: "p1" }),
        ),
      /needs "email" or "nickname"/,
    );
  });

  it("updates a people profile", () => {
    const request = buildRequest(
      access,
      crispConfig.parse({
        resource: "people",
        operation: "updateProfile",
        peopleId: "people_1",
        nickname: "Bob",
      }),
    );
    assert.deepEqual(request, {
      method: "PATCH",
      path: "/website/site-1/people/profile/people_1",
      body: { person: { nickname: "Bob" } },
    });
  });

  it("lists people profiles", () => {
    const request = buildRequest(
      access,
      crispConfig.parse({ resource: "people", operation: "listProfiles", pageNumber: 3 }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/website/site-1/people/profiles/3",
    });
  });

  it("encodes path IDs", () => {
    const request = buildRequest(
      access,
      crispConfig.parse({
        resource: "conversation",
        operation: "get",
        sessionId: "sess/1?x",
      }),
    );
    assert.equal(request.path, "/website/site-1/conversation/sess%2F1%3Fx");
  });
});

describe("crisp api", () => {
  it("unwraps the envelope data", async () => {
    const calls = mockFetch([
      { body: { error: false, reason: "resolved", data: [{ session_id: "s1" }] } },
    ]);
    const data = await callCrisp(
      access,
      { method: "GET", path: "/website/site-1/conversations/1" },
      options,
    );
    assert.deepEqual(data, [{ session_id: "s1" }]);
    assert.equal(
      headersOf(calls[0]).authorization,
      `Basic ${Buffer.from("id-123:secret-key").toString("base64")}`,
    );
    assert.equal(headersOf(calls[0])["X-Crisp-Tier"], "plugin");
  });

  it("throws on error status without leaking the key", async () => {
    mockFetch([{ status: 403, body: { error: true, reason: "forbidden", data: {} } }]);
    await assert.rejects(
      callCrisp(access, { method: "GET", path: "/website/site-1/conversations/1" }, options),
      (error: unknown) => {
        const message = String((error as Error).message);
        assert.match(message, /forbidden/);
        assert.match(message, /denied this action/);
        assert.doesNotMatch(message, /secret-key/);
        return true;
      },
    );
  });

  it("throws on envelope errors", async () => {
    mockFetch([{ status: 200, body: { error: true, reason: "invalid_input", data: {} } }]);
    await assert.rejects(
      callCrisp(access, { method: "GET", path: "/website/site-1/conversations/1" }, options),
      /invalid_input/,
    );
  });

  it("builds error messages from status and reason", () => {
    const error = crispErrorOf("GET /website/x", 404, { reason: "not_found" });
    assert.equal(error.name, "CrispError");
    assert.equal(error.status, 404);
    assert.match(error.message, /not_found/);
    assert.match(error.message, /could not find/);
  });
});

describe("crisp node", () => {
  it("runs an operation and returns unwrapped data", async () => {
    const calls = mockFetch([
      { body: { error: false, reason: "resolved", data: { session_id: "s1" } } },
    ]);
    const result = await run({
      resource: "conversation",
      operation: "get",
      sessionId: "s1",
    });
    assert.deepEqual(result, { port: "out", data: { session_id: "s1" } });
    assert.equal(urlOf(calls[0]).pathname, "/v1/website/site-1/conversation/s1");
  });

  it("uses websiteId from config over credential", async () => {
    const calls = mockFetch([{ body: { error: false, reason: "resolved", data: [] } }]);
    await run({
      resource: "conversation",
      operation: "list",
      websiteId: "site-override",
      pageNumber: 1,
    });
    assert.equal(urlOf(calls[0]).pathname, "/v1/website/site-override/conversations/1");
  });
});
