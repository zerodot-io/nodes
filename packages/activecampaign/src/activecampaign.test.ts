// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  ACTIVECAMPAIGN_CREDENTIAL,
  activecampaignAccess,
  activecampaignErrorOf,
  callActiveCampaign,
  callActiveCampaignList,
  normalizeBaseUrl,
} from "./api";
import { activecampaignConfig } from "./config";
import { activecampaignCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "https://account.api-us1.com/api/3", apiKey: "ac-secret-key" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: ACTIVECAMPAIGN_CREDENTIAL,
  data: { apiUrl: "https://account.api-us1.com", apiKey: "ac-secret-key" },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; text?: string; headers?: Record<string, string> };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const body = answer.text ?? (answer.status === 204 ? "" : JSON.stringify(answer.body ?? {}));
    return new Response(answer.status === 204 ? null : body, {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("activecampaign.api");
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

describe("activecampaign package", () => {
  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["activecampaign.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["activecampaign.api"],
    );
  });

  it("validates resource/operation pairs", () => {
    assert.equal(
      activecampaignConfig.safeParse({ resource: "contact", operation: "sync" }).success,
      true,
    );
    assert.equal(
      activecampaignConfig.safeParse({ resource: "list", operation: "delete" }).success,
      false,
    );
  });
});

describe("activecampaign access", () => {
  it("normalizes the base URL and appends /api/3 once", () => {
    assert.equal(normalizeBaseUrl("https://a.api-us1.com"), "https://a.api-us1.com/api/3");
    assert.equal(normalizeBaseUrl("https://a.api-us1.com/"), "https://a.api-us1.com/api/3");
    assert.equal(normalizeBaseUrl("https://a.api-us1.com/api/3"), "https://a.api-us1.com/api/3");
    assert.equal(normalizeBaseUrl("https://a.api-us1.com/api/3/"), "https://a.api-us1.com/api/3");
  });

  it("reads the credential and rejects missing values", () => {
    assert.deepEqual(activecampaignAccess(credential), access);
    assert.throws(() => activecampaignAccess(null), /needs an ActiveCampaign API credential/);
    assert.throws(
      () => activecampaignAccess({ type: ACTIVECAMPAIGN_CREDENTIAL, data: { apiKey: "k" } }),
      /no "apiUrl"/,
    );
    assert.throws(
      () =>
        activecampaignAccess({
          type: ACTIVECAMPAIGN_CREDENTIAL,
          data: { apiUrl: "https://a.api-us1.com" },
        }),
      /no "apiKey"/,
    );
  });
});

describe("activecampaign credential", () => {
  it("tests with GET /users/me", async () => {
    const calls = mockFetch([{ body: { user: { id: "1" } } }]);
    await activecampaignCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).href, "https://account.api-us1.com/api/3/users/me");
    assert.equal(headersOf(calls[0])["Api-Token"], "ac-secret-key");
  });
});

describe("activecampaign requests", () => {
  it("builds contact create and sync", () => {
    const create = buildRequest(
      activecampaignConfig.parse({
        resource: "contact",
        operation: "create",
        email: "a@b.co",
        firstName: "Ada",
        contactFields: { fieldValues: [{ field: "1", value: "x" }] },
      }),
    );
    assert.deepEqual(create.call, {
      method: "POST",
      path: "/contacts",
      body: {
        contact: {
          email: "a@b.co",
          firstName: "Ada",
          fieldValues: [{ field: "1", value: "x" }],
        },
      },
    });

    const sync = buildRequest(
      activecampaignConfig.parse({
        resource: "contact",
        operation: "sync",
        email: "a@b.co",
        lastName: "Lovelace",
      }),
    );
    assert.equal(sync.call.method, "POST");
    assert.equal(sync.call.path, "/contact/sync");
    assert.deepEqual(sync.call.body, { contact: { email: "a@b.co", lastName: "Lovelace" } });
  });

  it("builds contact get/list/update/delete", () => {
    assert.deepEqual(
      buildRequest(
        activecampaignConfig.parse({ resource: "contact", operation: "get", contactId: "7" }),
      ).call,
      { method: "GET", path: "/contacts/7" },
    );
    const list = buildRequest(
      activecampaignConfig.parse({ resource: "contact", operation: "getMany" }),
    );
    assert.deepEqual(list.call, { method: "GET", path: "/contacts" });
    assert.deepEqual(list.list, { itemsKey: "contacts" });

    const update = buildRequest(
      activecampaignConfig.parse({
        resource: "contact",
        operation: "update",
        contactId: "7",
        phone: "555",
      }),
    );
    assert.deepEqual(update.call, {
      method: "PUT",
      path: "/contacts/7",
      body: { contact: { phone: "555" } },
    });

    const del = buildRequest(
      activecampaignConfig.parse({ resource: "contact", operation: "delete", contactId: "7" }),
    );
    assert.deepEqual(del.call, { method: "DELETE", path: "/contacts/7" });
    assert.equal(del.deletedId, "7");
  });

  it("builds deal, account, tag, and list operations", () => {
    const deal = buildRequest(
      activecampaignConfig.parse({
        resource: "deal",
        operation: "create",
        dealTitle: "New deal",
        dealValue: 10000,
        dealCurrency: "usd",
        dealContact: "1",
        dealGroup: "2",
        dealStage: "3",
      }),
    );
    assert.deepEqual(deal.call, {
      method: "POST",
      path: "/deals",
      body: {
        deal: {
          title: "New deal",
          value: 10000,
          currency: "usd",
          contact: "1",
          group: "2",
          stage: "3",
        },
      },
    });

    const account = buildRequest(
      activecampaignConfig.parse({
        resource: "account",
        operation: "create",
        accountName: "Acme",
        accountUrl: "https://acme.test",
      }),
    );
    assert.deepEqual(account.call.body, {
      account: { name: "Acme", accountUrl: "https://acme.test" },
    });

    const tag = buildRequest(
      activecampaignConfig.parse({
        resource: "tag",
        operation: "create",
        tagName: "VIP",
        tagType: "contact",
        tagDescription: "Important",
      }),
    );
    assert.deepEqual(tag.call, {
      method: "POST",
      path: "/tags",
      body: { tag: { tag: "VIP", tagType: "contact", description: "Important" } },
    });

    const addTag = buildRequest(
      activecampaignConfig.parse({
        resource: "tag",
        operation: "addToContact",
        tagId: "9",
        tagContactId: "7",
      }),
    );
    assert.deepEqual(addTag.call, {
      method: "POST",
      path: "/contactTags",
      body: { contactTag: { contact: "7", tag: "9" } },
    });

    const removeTag = buildRequest(
      activecampaignConfig.parse({
        resource: "tag",
        operation: "removeFromContact",
        contactTagId: "55",
      }),
    );
    assert.deepEqual(removeTag.call, { method: "DELETE", path: "/contactTags/55" });
    assert.equal(removeTag.deletedId, "55");

    const addToList = buildRequest(
      activecampaignConfig.parse({
        resource: "list",
        operation: "addContact",
        listId: "3",
        listContactId: "7",
        listStatus: "1",
      }),
    );
    assert.deepEqual(addToList.call, {
      method: "POST",
      path: "/contactLists",
      body: { contactList: { list: "3", contact: "7", status: 1 } },
    });
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(activecampaignConfig.parse({ resource: "contact", operation: "create" })),
      /needs "email"/,
    );
    assert.throws(
      () =>
        buildRequest(
          activecampaignConfig.parse({ resource: "deal", operation: "create", dealTitle: " " }),
        ),
      /needs "dealTitle"/,
    );
  });
});

describe("activecampaign network calls", () => {
  it("sends Api-Token and JSON body", async () => {
    const calls = mockFetch([{ body: { contact: { id: "7", email: "a@b.co" } } }]);
    const result = await run({
      resource: "contact",
      operation: "create",
      email: "a@b.co",
      firstName: "Ada",
    });

    assert.equal(calls[0]?.url, "https://account.api-us1.com/api/3/contacts");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0])["Api-Token"], "ac-secret-key");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { contact: { email: "a@b.co", firstName: "Ada" } });
    assert.deepEqual(result, { port: "out", data: { contact: { id: "7", email: "a@b.co" } } });
  });

  it("lists with limit/offset and meta.total", async () => {
    const calls = mockFetch([
      { body: { contacts: [{ id: "1" }, { id: "2" }], meta: { total: "3" } } },
      { body: { contacts: [{ id: "3" }], meta: { total: "3" } } },
    ]);

    const result = await run({ resource: "contact", operation: "getMany", returnAll: true });
    assert.deepEqual(result, { port: "out", data: [{ id: "1" }, { id: "2" }, { id: "3" }] });
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "100");
    assert.equal(urlOf(calls[0]).searchParams.get("offset"), "0");
    assert.equal(urlOf(calls[1]).searchParams.get("offset"), "2");
  });

  it("respects limit and MAX_ITEMS cap in list helper", async () => {
    const calls = mockFetch([
      { body: { contacts: [{ id: "1" }, { id: "2" }], meta: { total: "10" } } },
    ]);
    const items = await callActiveCampaignList(
      access,
      { method: "GET", path: "/contacts" },
      { itemsKey: "contacts" },
      2,
      options,
    );
    assert.deepEqual(items, [{ id: "1" }, { id: "2" }]);
    assert.equal(calls.length, 1);
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "2");
  });

  it("returns deleted id for empty delete answers", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "contact", operation: "delete", contactId: "7" });
    assert.deepEqual(result, { port: "out", data: { id: "7", deleted: true } });
  });

  it("maps errors, includes Retry-After, and never leaks apiKey", async () => {
    mockFetch([
      {
        status: 429,
        headers: { "retry-after": "30" },
        body: { errors: [{ title: "Rate limit", detail: "Too many requests" }] },
      },
    ]);
    await assert.rejects(
      callActiveCampaign(access, { method: "GET", path: "/contacts" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.match(message, /Rate limit/);
        assert.match(message, /Retry-After: 30/);
        assert.doesNotMatch(message, /ac-secret-key/);
        return true;
      },
    );
  });

  it("parses defensive error shapes", () => {
    const error = activecampaignErrorOf("GET /contacts", 422, {
      errors: [
        { title: "Invalid", detail: "Bad email", source: { pointer: "/data/attributes/email" } },
      ],
    });
    assert.match(error.message, /Invalid: Bad email \(\/data\/attributes\/email\)/);
    assert.match(error.message, /rejected the request/);
    assert.doesNotMatch(error.message, /ac-secret-key/);
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "contact", operation: "get", contactId: "1" }, null),
      /needs an ActiveCampaign API credential/,
    );
  });
});
