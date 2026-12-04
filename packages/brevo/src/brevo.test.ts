// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { BrevoError, callBrevo, callBrevoList, urlOf } from "./api";
import { brevoConfig } from "./config";
import { brevoCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { unwrap } from "./node";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { apiKey: "secret-key" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: "brevo.apiKey", data: { apiKey: "secret-key" } };

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; headers?: Record<string, string> };

function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const body = answer.status === 204 ? null : JSON.stringify(answer.body ?? {});
    return new Response(body, { status: answer.status ?? 200, headers: answer.headers });
  });
  return calls;
}

const run = async (config: Record<string, unknown>) => {
  const definition = def("brevo.api");
  return await definition.run({
    config: definition.config.parse(config),
    input: null,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

const build = (config: Record<string, unknown>) => buildRequest(brevoConfig.parse(config));

afterEach(() => mock.restoreAll());

describe("brevo config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      brevoConfig.safeParse({ resource: "transactionalEmail", operation: "create" }).success,
      false,
    );
    assert.equal(
      brevoConfig.safeParse({
        resource: "transactionalEmail",
        operation: "send",
        sender: { email: "from@example.com" },
        to: [{ email: "to@example.com" }],
        subject: "Hello",
        htmlContent: "<p>Hello</p>",
      }).success,
      true,
    );
  });

  it("requires a subject unless a template is set", () => {
    const base = {
      resource: "transactionalEmail",
      operation: "send",
      sender: { email: "from@example.com" },
      to: [{ email: "to@example.com" }],
      htmlContent: "<p>Hello</p>",
    };
    assert.equal(brevoConfig.safeParse(base).success, false);
    assert.equal(brevoConfig.safeParse({ ...base, templateId: 3 }).success, true);
  });

  it("requires sender, recipient, and content for transactionalEmail.send", () => {
    assert.equal(
      brevoConfig.safeParse({
        resource: "transactionalEmail",
        operation: "send",
        sender: { email: "" },
        to: [],
      }).success,
      false,
    );
    assert.equal(
      brevoConfig.safeParse({
        resource: "transactionalEmail",
        operation: "send",
        sender: { email: "from@example.com" },
        to: [{ email: "to@example.com" }],
        subject: "Hello",
        htmlContent: "<p>Hello</p>",
      }).success,
      true,
    );
  });
});

describe("brevo request", () => {
  it("builds contact.create", () => {
    const { call } = build({
      resource: "contact",
      operation: "create",
      email: " ada@example.com ",
      attributes: { FIRSTNAME: "Ada" },
      listIds: [2, 5],
      updateEnabled: true,
      extId: "ext-1",
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/contacts");
    assert.deepEqual(call.body, {
      email: "ada@example.com",
      attributes: { FIRSTNAME: "Ada" },
      listIds: [2, 5],
      updateEnabled: true,
      ext_id: "ext-1",
    });
  });

  it("builds contact.get with encoded identifier and identifierType", () => {
    const { call } = build({
      resource: "contact",
      operation: "get",
      identifier: "a+b@example.com",
      identifierType: "email_id",
    });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/contacts/a%2Bb%40example.com");
    assert.deepEqual(call.query, { identifierType: "email_id" });
  });

  it("builds contact.getMany as list", () => {
    const request = build({
      resource: "contact",
      operation: "getMany",
      filters: { sort: "desc", modifiedSince: "2026-01-01T00:00:00.000Z" },
    });
    assert.deepEqual(request.list, { key: "contacts" });
    assert.equal(request.call.path, "/contacts");
    assert.equal(request.call.query?.sort, "desc");
  });

  it("builds contact.update and delete", () => {
    const update = build({
      resource: "contact",
      operation: "update",
      identifier: "42",
      identifierType: "contact_id",
      attributes: { FIRSTNAME: "Grace" },
      unlinkListIds: [3],
    });
    assert.equal(update.call.method, "PUT");
    assert.equal(update.call.path, "/contacts/42");
    assert.deepEqual(update.call.query, { identifierType: "contact_id" });
    assert.deepEqual(update.call.body, { attributes: { FIRSTNAME: "Grace" }, unlinkListIds: [3] });

    const del = build({
      resource: "contact",
      operation: "delete",
      identifier: "ext-1",
      identifierType: "ext_id",
    });
    assert.equal(del.call.method, "DELETE");
    assert.equal(del.call.path, "/contacts/ext-1");
  });

  it("builds transactionalEmail.send", () => {
    const { call } = build({
      resource: "transactionalEmail",
      operation: "send",
      sender: { email: "from@example.com", name: "Sender" },
      to: [{ email: "to@example.com", name: "To" }],
      subject: "Hello",
      htmlContent: "<p>Hello</p>",
      replyTo: { email: "reply@example.com" },
      tags: ["welcome"],
      params: { firstName: "Ada" },
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/smtp/email");
    assert.deepEqual(call.body, {
      sender: { email: "from@example.com", name: "Sender" },
      to: [{ email: "to@example.com", name: "To" }],
      subject: "Hello",
      htmlContent: "<p>Hello</p>",
      replyTo: { email: "reply@example.com" },
      tags: ["welcome"],
      params: { firstName: "Ada" },
    });
  });
});

describe("brevo api", () => {
  it("builds urls and omits empty query values", () => {
    const url = urlOf({ method: "GET", path: "/contacts", query: { limit: 10, filter: "" } });
    assert.equal(url.toString(), "https://api.brevo.com/v3/contacts?limit=10");
  });

  it("sends api-key header and returns json", async () => {
    const calls = mockFetch([{ body: { id: 7 } }]);
    const answer = await callBrevo(
      access,
      { method: "POST", path: "/contacts", body: { email: "a@b.c" } },
      options,
    );
    assert.deepEqual(answer, { id: 7 });
    assert.equal(calls[0]?.init.method, "POST");
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers["api-key"], "secret-key");
    assert.equal(headers["content-type"], "application/json");
  });

  it("returns empty object for 204", async () => {
    mockFetch([{ status: 204 }]);
    const answer = await callBrevo(access, { method: "DELETE", path: "/contacts/1" }, options);
    assert.deepEqual(answer, {});
    assert.deepEqual(unwrap(answer), { success: true });
  });

  it("maps Brevo errors without leaking the key", async () => {
    mockFetch([{ status: 401, body: { code: "unauthorized", message: "Key not found" } }]);
    await assert.rejects(
      () => callBrevo(access, { method: "GET", path: "/account" }, options),
      (error: unknown) => {
        assert.ok(error instanceof BrevoError);
        assert.equal(error.status, 401);
        assert.equal(error.code, "unauthorized");
        assert.match(error.message, /Key not found/);
        assert.doesNotMatch(error.message, /secret-key/);
        return true;
      },
    );
  });

  it("maps 429 with retry-after", async () => {
    mockFetch([
      {
        status: 429,
        body: { code: "rate_limit", message: "Too many" },
        headers: { "retry-after": "3" },
      },
    ]);
    await assert.rejects(
      () => callBrevo(access, { method: "GET", path: "/contacts" }, options),
      (error: unknown) => {
        assert.ok(error instanceof BrevoError);
        assert.equal(error.status, 429);
        assert.equal(error.retryAfter, 3);
        return true;
      },
    );
  });

  it("paginates by offset/limit and count", async () => {
    const calls = mockFetch([
      { body: { contacts: [{ id: 1 }, { id: 2 }], count: 3 } },
      { body: { contacts: [{ id: 3 }], count: 3 } },
    ]);
    const items = await callBrevoList(
      access,
      { method: "GET", path: "/contacts" },
      "contacts",
      null,
      options,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }, { id: 3 }]);
    assert.match(String(calls[0]?.url), /offset=0/);
    assert.match(String(calls[1]?.url), /offset=2/);
  });
});

describe("brevo node", () => {
  it("exposes node and credential", () => {
    assert.equal(nodes.length, 1);
    assert.equal(nodes[0]?.type, "brevo.api");
    assert.equal(credentialTypes[0]?.type, "brevo.apiKey");
  });

  it("credential test calls GET /account", async () => {
    const calls = mockFetch([{ body: { email: "me@example.com" } }]);
    await brevoCredential.test?.(credential as never);
    assert.match(String(calls[0]?.url), /\/account$/);
    assert.equal(calls[0]?.init.method, "GET");
  });

  it("runs getMany and returns items", async () => {
    mockFetch([{ body: { contacts: [{ id: 1 }], count: 1 } }]);
    const result = await run({ resource: "contact", operation: "getMany", returnAll: true });
    assert.deepEqual(result, { port: "out", data: [{ id: 1 }] });
  });

  it("runs send and returns messageId", async () => {
    mockFetch([{ status: 201, body: { messageId: "<msg@brevo>" } }]);
    const result = await run({
      resource: "transactionalEmail",
      operation: "send",
      sender: { email: "from@example.com" },
      to: [{ email: "to@example.com" }],
      subject: "Hi",
      htmlContent: "<p>Hi</p>",
    });
    assert.deepEqual(result, { port: "out", data: { messageId: "<msg@brevo>" } });
  });
});
