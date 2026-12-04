// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  baseUrlForRegion,
  callIntercom,
  INTERCOM_CREDENTIAL,
  intercomAccess,
  intercomErrorOf,
} from "./api";
import { intercomConfig } from "./config";
import { intercomCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { accessToken: "secret-token", baseUrl: "https://api.intercom.io" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: INTERCOM_CREDENTIAL,
  data: { accessToken: "secret-token", region: "us" },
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
  const definition = def("intercom.api");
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

describe("intercom config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      intercomConfig.safeParse({ resource: "contact", operation: "reply" }).success,
      false,
    );
    assert.equal(
      intercomConfig.safeParse({
        resource: "conversation",
        operation: "reply",
        id: "c1",
        body: "hi",
        messageType: "comment",
        adminId: "a1",
      }).success,
      true,
    );
  });

  it("requires fields for key operations", () => {
    assert.equal(
      intercomConfig.safeParse({ resource: "contact", operation: "get" }).success,
      false,
    );
    assert.equal(
      intercomConfig.safeParse({ resource: "note", operation: "create", contactId: "ct1" }).success,
      false,
    );
    assert.equal(
      intercomConfig.safeParse({ resource: "contact", operation: "search" }).success,
      false,
    );
    assert.equal(
      intercomConfig.safeParse({
        resource: "conversation",
        operation: "reply",
        id: "cv1",
        body: "hi",
        messageType: "comment",
      }).success,
      false,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["intercom.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["intercom.api"],
    );
  });
});

describe("intercom credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => intercomAccess(null), /needs an Intercom credential/);
    assert.throws(
      () =>
        intercomAccess({
          type: INTERCOM_CREDENTIAL,
          data: { accessToken: "", region: "us" },
        }),
      /no "accessToken"/,
    );
  });

  it("resolves region base URLs and defaults to us", () => {
    assert.equal(baseUrlForRegion(undefined), "https://api.intercom.io");
    assert.equal(baseUrlForRegion("us"), "https://api.intercom.io");
    assert.equal(baseUrlForRegion("eu"), "https://api.eu.intercom.io");
    assert.equal(baseUrlForRegion("au"), "https://api.au.intercom.io");
    assert.throws(() => baseUrlForRegion("xx"), /must be us, eu, or au/);
  });

  it("uses the credential region", () => {
    const resolved = intercomAccess({
      type: INTERCOM_CREDENTIAL,
      data: { accessToken: "tok", region: "eu" },
    });
    assert.deepEqual(resolved, { accessToken: "tok", baseUrl: "https://api.eu.intercom.io" });
  });

  it("tests the credential with GET /me", async () => {
    const calls = mockFetch([{ body: { type: "admin", id: "1" } }]);
    await intercomCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).toString(), "https://api.intercom.io/me");
    assert.equal(calls[0]?.init.method, "GET");
    const headers = headersOf(calls[0]);
    assert.equal(headers.authorization, "Bearer secret-token");
    assert.equal(headers.accept, "application/json");
    assert.equal(headers["intercom-version"], "2.14");
  });

  it("fails the test with an Intercom message", async () => {
    mockFetch([
      {
        status: 401,
        body: {
          type: "error.list",
          errors: [{ code: "token_unauthorized", message: "Unauthorized" }],
        },
      },
    ]);
    await assert.rejects(
      Promise.resolve(intercomCredential.test?.(credential as never)),
      /Unauthorized.*did not accept the access token/,
    );
  });
});

describe("intercom requests", () => {
  it("builds contact requests", () => {
    assert.deepEqual(
      buildRequest(
        intercomConfig.parse({
          resource: "contact",
          operation: "create",
          email: "a@b.com",
          name: "Ada",
          role: "user",
          customAttributes: '{"plan":"pro"}',
        }),
      ),
      {
        method: "POST",
        path: "/contacts",
        body: {
          role: "user",
          email: "a@b.com",
          name: "Ada",
          custom_attributes: { plan: "pro" },
        },
      },
    );

    assert.deepEqual(
      buildRequest(intercomConfig.parse({ resource: "contact", operation: "get", id: "ct1" })),
      { method: "GET", path: "/contacts/ct1" },
    );

    assert.deepEqual(
      buildRequest(
        intercomConfig.parse({
          resource: "contact",
          operation: "update",
          id: "ct1",
          phone: "+1",
        }),
      ),
      { method: "PUT", path: "/contacts/ct1", body: { phone: "+1" } },
    );

    assert.deepEqual(
      buildRequest(
        intercomConfig.parse({
          resource: "contact",
          operation: "list",
          perPage: 50,
          startingAfter: "abc",
        }),
      ),
      { method: "GET", path: "/contacts", query: { per_page: 50, starting_after: "abc" } },
    );

    assert.deepEqual(
      buildRequest(
        intercomConfig.parse({
          resource: "contact",
          operation: "search",
          query: '{"field":"email","operator":"=","value":"a@b.com"}',
          perPage: 25,
          startingAfter: "next",
        }),
      ),
      {
        method: "POST",
        path: "/contacts/search",
        body: {
          query: { field: "email", operator: "=", value: "a@b.com" },
          pagination: { per_page: 25, starting_after: "next" },
        },
      },
    );
  });

  it("builds conversation requests", () => {
    assert.deepEqual(
      buildRequest(
        intercomConfig.parse({
          resource: "conversation",
          operation: "create",
          fromType: "user",
          fromId: "u1",
          body: "Hello",
        }),
      ),
      {
        method: "POST",
        path: "/conversations",
        body: { from: { type: "user", id: "u1" }, body: "Hello" },
      },
    );

    assert.deepEqual(
      buildRequest(intercomConfig.parse({ resource: "conversation", operation: "get", id: "cv1" })),
      { method: "GET", path: "/conversations/cv1" },
    );

    assert.deepEqual(
      buildRequest(intercomConfig.parse({ resource: "conversation", operation: "list" })),
      { method: "GET", path: "/conversations" },
    );

    assert.deepEqual(
      buildRequest(
        intercomConfig.parse({
          resource: "conversation",
          operation: "search",
          query: '{"field":"open","operator":"=","value":true}',
        }),
      ),
      {
        method: "POST",
        path: "/conversations/search",
        body: { query: { field: "open", operator: "=", value: true } },
      },
    );

    assert.deepEqual(
      buildRequest(
        intercomConfig.parse({
          resource: "conversation",
          operation: "reply",
          id: "cv1",
          messageType: "comment",
          adminId: "ad1",
          body: "Reply",
        }),
      ),
      {
        method: "POST",
        path: "/conversations/cv1/reply",
        body: { message_type: "comment", type: "admin", admin_id: "ad1", body: "Reply" },
      },
    );
  });

  it("builds note requests", () => {
    assert.deepEqual(
      buildRequest(
        intercomConfig.parse({
          resource: "note",
          operation: "create",
          contactId: "ct1",
          adminId: "ad1",
          body: "Note body",
        }),
      ),
      {
        method: "POST",
        path: "/contacts/ct1/notes",
        body: { body: "Note body", admin_id: "ad1" },
      },
    );

    assert.deepEqual(
      buildRequest(
        intercomConfig.parse({
          resource: "note",
          operation: "list",
          contactId: "ct1",
          perPage: 10,
        }),
      ),
      { method: "GET", path: "/contacts/ct1/notes", query: { per_page: 10 } },
    );
  });

  it("encodes IDs and validates JSON fields", () => {
    assert.deepEqual(
      buildRequest(intercomConfig.parse({ resource: "contact", operation: "get", id: "a/b" })),
      { method: "GET", path: "/contacts/a%2Fb" },
    );
    assert.throws(
      () =>
        buildRequest(
          intercomConfig.parse({
            resource: "contact",
            operation: "search",
            query: "{not json}",
          }),
        ),
      /"query" to be valid JSON/,
    );
  });
});

describe("intercom network calls", () => {
  it("sends required headers and returns data", async () => {
    const calls = mockFetch([{ body: { type: "list", data: [] } }]);
    const result = await run({ resource: "contact", operation: "list" });

    assert.equal(calls.length, 1);
    assert.equal(urlOf(calls[0]).toString(), "https://api.intercom.io/contacts");
    const headers = headersOf(calls[0]);
    assert.equal(headers.authorization, "Bearer secret-token");
    assert.equal(headers.accept, "application/json");
    assert.equal(headers["intercom-version"], "2.14");
    assert.equal(headers["content-type"], undefined);
    assert.deepEqual(result, { port: "out", data: { type: "list", data: [] } });
  });

  it("sends JSON body and content-type for write operations", async () => {
    const calls = mockFetch([{ body: { type: "contact", id: "ct1" } }]);
    await run({
      resource: "contact",
      operation: "create",
      email: "a@b.com",
      role: "user",
    });
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { role: "user", email: "a@b.com" });
  });

  it("fails when a 2xx answer is not JSON", async () => {
    mockFetch([{ status: 200, text: "<html>ok</html>" }]);
    await assert.rejects(
      run({ resource: "contact", operation: "get", id: "ct1" }),
      /answer is not JSON/,
    );
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "contact", operation: "get", id: "ct1" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Intercom error.list and status hints", async () => {
    mockFetch([
      {
        status: 404,
        body: {
          type: "error.list",
          errors: [{ code: "not_found", message: "Contact not found", field: "id" }],
        },
      },
    ]);
    await assert.rejects(
      run({ resource: "contact", operation: "get", id: "missing" }),
      /Contact not found \(id\).*could not find the requested resource/,
    );

    mockFetch([
      { status: 429, body: { type: "error.list", errors: [{ message: "Rate limited" }] } },
    ]);
    await assert.rejects(
      run({ resource: "contact", operation: "list" }),
      /Rate limited.*rate limit reached/i,
    );
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([
      {
        status: 401,
        body: { type: "error.list", errors: [{ code: "unauthorized", message: "Unauthorized" }] },
      },
    ]);
    await assert.rejects(
      callIntercom(access, { method: "GET", path: "/me" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /secret-token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "contact", operation: "list" }, null),
      /needs an Intercom credential/,
    );
  });
});

describe("intercom error helper", () => {
  it("formats error.list details without leaking secrets", () => {
    const error = intercomErrorOf("GET /me", 401, {
      type: "error.list",
      request_id: "r1",
      errors: [{ code: "token_unauthorized", message: "Unauthorized" }],
    });
    assert.match(error.message, /Unauthorized/);
    assert.doesNotMatch(error.message, /secret-token/);
    assert.equal(error.status, 401);
  });
});
