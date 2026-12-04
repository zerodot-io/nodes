// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  CONVERTKIT_CREDENTIAL,
  ConvertkitError,
  callConvertkit,
  callConvertkitList,
  convertkitAccess,
} from "./api";
import { convertkitConfig } from "./config";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
// Made at run time, so a secret scanner does not see a key-like text.
const API_KEY = `kit_${"a".repeat(24)}`;
const access = { apiKey: API_KEY };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: CONVERTKIT_CREDENTIAL, data: { apiKey: API_KEY } };

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = {
  body?: unknown;
  text?: string;
  status?: number;
  headers?: Record<string, string>;
};

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const body =
      answer.text !== undefined
        ? answer.text
        : answer.status === 204
          ? null
          : JSON.stringify(answer.body ?? {});
    return new Response(body, {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));

const run = async (config: Record<string, unknown>) => {
  const definition = def("convertkit.api");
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

const build = (config: Record<string, unknown>) => buildRequest(convertkitConfig.parse(config));

afterEach(() => mock.restoreAll());

describe("convertkit access", () => {
  it("reads the API key from the credential", () => {
    assert.deepEqual(convertkitAccess(credential), access);
  });

  it("needs a ConvertKit credential with a key", () => {
    assert.throws(() => convertkitAccess(null), /ConvertKit credential/);
    assert.throws(() => convertkitAccess({ type: "convertkit.apiKey", data: {} }), /no "apiKey"/);
    assert.throws(
      () => convertkitAccess({ type: "other", data: { apiKey: API_KEY } }),
      /ConvertKit credential/,
    );
  });
});

describe("convertkit config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      convertkitConfig.safeParse({ resource: "subscriber", operation: "tagSubscriber" }).success,
      false,
    );
    assert.equal(
      convertkitConfig.safeParse({ resource: "tag", operation: "tagSubscriber" }).success,
      true,
    );
  });

  it("has a label and a hint for each resource and operation", () => {
    const meta = convertkitConfig.shape.resource.meta() as {
      labels?: Record<string, string>;
      hints?: Record<string, string>;
    };
    for (const resource of ["subscriber", "tag", "form", "customField", "broadcast"]) {
      assert.ok(meta.labels?.[resource], `resource ${resource} label`);
      assert.ok(meta.hints?.[resource], `resource ${resource} hint`);
    }
    const opMeta = convertkitConfig.shape.operation.meta() as {
      labels?: Record<string, string>;
      hints?: Record<string, string>;
    };
    for (const op of ["getAll", "get", "create", "update", "tagSubscriber", "addSubscriber"]) {
      assert.ok(opMeta.labels?.[op], `operation ${op} label`);
      assert.ok(opMeta.hints?.[op], `operation ${op} hint`);
    }
  });
});

describe("convertkit request", () => {
  it("lists subscribers with filters", () => {
    const request = build({
      resource: "subscriber",
      operation: "getAll",
      subscriberFilters: { emailAddress: "ada@example.com", state: "active" },
    });
    assert.equal(request.itemsKey, "subscribers");
    assert.deepEqual(request.call, {
      method: "GET",
      path: "/v4/subscribers",
      query: { email_address: "ada@example.com", status: "active" },
    });
  });

  it("gets a subscriber", () => {
    const { call } = build({ resource: "subscriber", operation: "get", subscriberId: "42" });
    assert.deepEqual(call, { method: "GET", path: "/v4/subscribers/42" });
  });

  it("creates a subscriber (upsert)", () => {
    const { call } = build({
      resource: "subscriber",
      operation: "create",
      email: "ada@example.com",
      firstName: "Ada",
      fields: { LastName: "Lovelace" },
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/v4/subscribers");
    assert.deepEqual(call.body, {
      email_address: "ada@example.com",
      first_name: "Ada",
      fields: { LastName: "Lovelace" },
    });
  });

  it("updates a subscriber", () => {
    const { call } = build({
      resource: "subscriber",
      operation: "update",
      subscriberId: "42",
      email: "grace@example.com",
      firstName: "Grace",
      subscriberState: "inactive",
    });
    assert.equal(call.method, "PUT");
    assert.equal(call.path, "/v4/subscribers/42");
    assert.deepEqual(call.body, {
      email_address: "grace@example.com",
      first_name: "Grace",
      state: "inactive",
    });
  });

  it("needs an email address to update a subscriber", () => {
    assert.throws(
      () => build({ resource: "subscriber", operation: "update", subscriberId: "42" }),
      /needs "email"/,
    );
  });

  it("shows email for subscriber update and limits Return All in its description", () => {
    const emailMeta = convertkitConfig.shape.email.meta() as { showWhen: unknown };
    const rules = emailMeta.showWhen as { resource: string[]; operation: string[] }[];
    assert.ok(
      rules.some(
        (rule) => rule.resource.includes("subscriber") && rule.operation.includes("update"),
      ),
    );
    const returnAll = convertkitConfig.shape.returnAll.meta() as { description: string };
    assert.match(returnAll.description, /5000/);
  });

  it("lists and creates tags", () => {
    const list = build({ resource: "tag", operation: "getAll" });
    assert.equal(list.itemsKey, "tags");
    assert.deepEqual(list.call, { method: "GET", path: "/v4/tags" });
    const create = build({ resource: "tag", operation: "create", name: "VIP" });
    assert.deepEqual(create.call, { method: "POST", path: "/v4/tags", body: { name: "VIP" } });
  });

  it("tags a subscriber", () => {
    const { call } = build({
      resource: "tag",
      operation: "tagSubscriber",
      tagId: "7",
      email: "ada@example.com",
      firstName: "Ada",
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/v4/tags/7/subscribers");
    assert.deepEqual(call.body, { email_address: "ada@example.com", first_name: "Ada" });
  });

  it("lists forms and adds a subscriber to a form", () => {
    const list = build({ resource: "form", operation: "getAll" });
    assert.equal(list.itemsKey, "forms");
    const add = build({
      resource: "form",
      operation: "addSubscriber",
      formId: "9",
      email: "ada@example.com",
    });
    assert.equal(add.call.method, "POST");
    assert.equal(add.call.path, "/v4/forms/9/subscribers");
    assert.deepEqual(add.call.body, { email_address: "ada@example.com" });
  });

  it("lists and creates custom fields", () => {
    const list = build({ resource: "customField", operation: "getAll" });
    assert.equal(list.itemsKey, "custom_fields");
    assert.equal(list.call.path, "/v4/custom_fields");
    const create = build({
      resource: "customField",
      operation: "create",
      label: "Last name",
      key: "last_name",
    });
    assert.deepEqual(create.call, {
      method: "POST",
      path: "/v4/custom_fields",
      body: { label: "Last name", key: "last_name" },
    });
  });

  it("creates a custom field from name when label is missing", () => {
    const { call } = build({ resource: "customField", operation: "create", name: "Company" });
    assert.deepEqual(call.body, { label: "Company" });
  });

  it("lists, gets, and creates broadcasts", () => {
    const list = build({ resource: "broadcast", operation: "getAll" });
    assert.equal(list.itemsKey, "broadcasts");
    const get = build({ resource: "broadcast", operation: "get", broadcastId: "5" });
    assert.deepEqual(get.call, { method: "GET", path: "/v4/broadcasts/5" });
    const create = build({
      resource: "broadcast",
      operation: "create",
      subject: "Hello",
      content: "<p>Hi</p>",
      description: "Weekly",
      emailAddress: "news@example.com",
      emailTemplateId: "3",
      public: true,
      publishedAt: "2025-01-01T00:00:00Z",
      sendAt: "2025-01-02T00:00:00Z",
      previewText: "Preview",
    });
    assert.deepEqual(create.call, {
      method: "POST",
      path: "/v4/broadcasts",
      body: {
        subject: "Hello",
        content: "<p>Hi</p>",
        description: "Weekly",
        email_address: "news@example.com",
        email_template_id: "3",
        public: true,
        published_at: "2025-01-01T00:00:00Z",
        send_at: "2025-01-02T00:00:00Z",
        preview_text: "Preview",
      },
    });
  });

  it("rejects missing or bad values", () => {
    assert.throws(
      () => build({ resource: "subscriber", operation: "get" }),
      /needs "subscriberId"/,
    );
    assert.throws(() => build({ resource: "subscriber", operation: "create" }), /needs "email"/);
    assert.throws(
      () => build({ resource: "subscriber", operation: "create", email: "not-email" }),
      /not an email address/,
    );
    assert.throws(
      () => build({ resource: "subscriber", operation: "get", subscriberId: "../x" }),
      /not a valid ID/,
    );
    assert.throws(() => build({ resource: "tag", operation: "create" }), /needs "name"/);
    assert.throws(
      () => build({ resource: "tag", operation: "tagSubscriber", tagId: "1" }),
      /needs "email"/,
    );
    assert.throws(
      () => build({ resource: "form", operation: "addSubscriber", formId: "1" }),
      /needs "email"/,
    );
    assert.throws(() => build({ resource: "broadcast", operation: "get" }), /needs "broadcastId"/);
  });
});

describe("convertkit api", () => {
  it("sends X-Kit-Api-Key to the Kit host, not Bearer", async () => {
    const calls = mockFetch([{ body: { account: { name: "Test" } } }]);
    await callConvertkit(access, { method: "GET", path: "/v4/account" }, options);
    assert.equal(calls[0]?.url, "https://api.kit.com/v4/account");
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers["X-Kit-Api-Key"], API_KEY);
    assert.equal(headers.authorization, undefined);
    assert.equal(headers.accept, "application/json");
  });

  it("sends JSON body and content-type", async () => {
    const calls = mockFetch([{ body: { subscriber: { id: 1 } } }]);
    await callConvertkit(
      access,
      { method: "POST", path: "/v4/subscribers", body: { email_address: "a@b.co" } },
      options,
    );
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { email_address: "a@b.co" });
  });

  it("leaves out empty query values", async () => {
    const calls = mockFetch([{ body: { subscribers: [] } }]);
    await callConvertkit(
      access,
      { method: "GET", path: "/v4/subscribers", query: { status: "active", after: "" } },
      options,
    );
    assert.equal(calls[0]?.url, "https://api.kit.com/v4/subscribers?status=active");
  });

  it("handles 429 plain text Retry later with no Retry-After", async () => {
    mockFetch([{ status: 429, text: "Retry later" }]);
    await assert.rejects(
      callConvertkit(access, { method: "GET", path: "/v4/subscribers" }, options),
      (error: unknown) => {
        assert.ok(error instanceof ConvertkitError);
        assert.equal(error.status, 429);
        assert.match(error.message, /Retry later/);
        assert.match(error.message, /Try again later/);
        assert.ok(!error.message.includes(API_KEY));
        return true;
      },
    );
  });

  it("returns an error with details and never leaks the key", async () => {
    mockFetch([
      {
        status: 422,
        body: { message: "Validation failed", errors: ["Email is invalid"] },
      },
    ]);
    await assert.rejects(
      callConvertkit(access, { method: "POST", path: "/v4/subscribers", body: {} }, options),
      (error: unknown) => {
        assert.ok(error instanceof ConvertkitError);
        assert.equal(error.status, 422);
        assert.match(error.message, /Validation failed/);
        assert.match(error.message, /Email is invalid/);
        assert.ok(!error.message.includes(API_KEY));
        return true;
      },
    );
  });

  it("handles 401 hint", async () => {
    mockFetch([{ status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(
      callConvertkit(access, { method: "GET", path: "/v4/account" }, options),
      /did not accept the API key/,
    );
  });

  it("returns empty object on 204", async () => {
    mockFetch([{ status: 204 }]);
    const result = await callConvertkit(access, { method: "DELETE", path: "/v4/tags/1" }, options);
    assert.deepEqual(result, {});
  });

  it("follows cursor pagination with after/end_cursor/has_next_page", async () => {
    const calls = mockFetch([
      {
        body: {
          subscribers: [{ id: 1 }, { id: 2 }],
          pagination: { has_next_page: true, end_cursor: "cur1" },
        },
      },
      {
        body: {
          subscribers: [{ id: 3 }],
          pagination: { has_next_page: false, end_cursor: "cur2" },
        },
      },
    ]);
    const items = await callConvertkitList(
      access,
      { method: "GET", path: "/v4/subscribers" },
      "subscribers",
      null,
      options,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }, { id: 3 }]);
    assert.equal(calls.length, 2);
    const first = new URL(calls[0]?.url ?? "");
    assert.equal(first.searchParams.get("per_page"), "1000");
    assert.equal(first.searchParams.get("after"), null);
    const second = new URL(calls[1]?.url ?? "");
    assert.equal(second.searchParams.get("after"), "cur1");
  });

  it("stops at limit and asks for no more than needed", async () => {
    const calls = mockFetch([
      {
        body: {
          tags: [{ id: 1 }, { id: 2 }, { id: 3 }],
          pagination: { has_next_page: true, end_cursor: "c1" },
        },
      },
    ]);
    const items = await callConvertkitList(
      access,
      { method: "GET", path: "/v4/tags" },
      "tags",
      2,
      options,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }]);
    assert.equal(calls.length, 1);
    assert.equal(new URL(calls[0]?.url ?? "").searchParams.get("per_page"), "2");
  });

  it("stops on empty page", async () => {
    const calls = mockFetch([{ body: { subscribers: [], pagination: { has_next_page: false } } }]);
    const items = await callConvertkitList(
      access,
      { method: "GET", path: "/v4/subscribers" },
      "subscribers",
      null,
      options,
    );
    assert.deepEqual(items, []);
    assert.equal(calls.length, 1);
  });

  it("supports top-level cursor pagination fields", async () => {
    const calls = mockFetch([
      { body: { forms: [{ id: 1 }], has_next_page: true, end_cursor: "next" } },
      { body: { forms: [{ id: 2 }], has_next_page: false, end_cursor: null } },
    ]);
    const items = await callConvertkitList(
      access,
      { method: "GET", path: "/v4/forms" },
      "forms",
      null,
      options,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }]);
    assert.equal(new URL(calls[1]?.url ?? "").searchParams.get("after"), "next");
  });

  it("handles 429 with no body", async () => {
    mockFetch([{ status: 429, text: "" }]);
    await assert.rejects(
      callConvertkit(access, { method: "GET", path: "/v4/tags" }, options),
      (error: unknown) => {
        assert.ok(error instanceof ConvertkitError);
        assert.equal(error.status, 429);
        assert.match(error.message, /Retry later/);
        return true;
      },
    );
  });
});

describe("convertkit node", () => {
  it("lists subscribers", async () => {
    mockFetch([
      {
        body: {
          subscribers: [{ id: 1 }],
          pagination: { has_next_page: false, end_cursor: null },
        },
      },
    ]);
    const result = await run({ resource: "subscriber", operation: "getAll" });
    assert.deepEqual(result, { port: "out", data: [{ id: 1 }] });
  });

  it("creates a subscriber and returns the response", async () => {
    const calls = mockFetch([{ status: 201, body: { subscriber: { id: 1 } } }]);
    const result = await run({
      resource: "subscriber",
      operation: "create",
      email: "ada@example.com",
    });
    assert.deepEqual(result, { port: "out", data: { subscriber: { id: 1 } } });
    assert.equal(calls[0]?.init.method, "POST");
  });

  it("returns success for empty body responses", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({
      resource: "tag",
      operation: "tagSubscriber",
      tagId: "1",
      email: "a@b.co",
    });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("needs a ConvertKit credential", async () => {
    const definition = def("convertkit.api");
    await assert.rejects(
      Promise.resolve(
        definition.run({
          config: definition.config.parse({ resource: "subscriber", operation: "getAll" }),
          credential: null,
          signal,
        } as never),
      ),
      /ConvertKit credential/,
    );
  });
});

describe("convertkit credential", () => {
  it("tests the key with GET /v4/account", async () => {
    const calls = mockFetch([{ body: { account: { name: "Test" } } }]);
    await credentialTypes[0]?.test?.(credential as never);
    assert.equal(calls[0]?.url, "https://api.kit.com/v4/account");
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers["X-Kit-Api-Key"], API_KEY);
    assert.equal(headers.authorization, undefined);
  });

  it("declares the credential metadata", () => {
    assert.equal(credentialTypes[0]?.type, "convertkit.apiKey");
    assert.deepEqual(credentialTypes[0]?.secretFields, ["apiKey"]);
  });

  it("rejects a missing key", async () => {
    await assert.rejects(
      credentialTypes[0]?.test?.({ type: "convertkit.apiKey", data: {} } as never) ??
        Promise.resolve(),
      /no "apiKey"/,
    );
  });
});
