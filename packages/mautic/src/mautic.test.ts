// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  basicAuth,
  callMautic,
  extractItems,
  extractTotal,
  MAUTIC_CREDENTIAL,
  mauticAccess,
  mauticErrorOf,
  normalizeBaseUrl,
} from "./api";
import { mauticConfig } from "./config";
import { mauticCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildListRequest, buildRequest, listKeys } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = {
  baseUrl: "https://mautic.example.com",
  username: "admin",
  password: "secret-pass",
};
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: MAUTIC_CREDENTIAL,
  data: {
    baseUrl: "https://mautic.example.com/",
    username: "admin",
    password: "secret-pass",
  },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; text?: string };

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
  const definition = def("mautic.api");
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

describe("mautic config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      mauticConfig.safeParse({ resource: "contact", operation: "sendToSegment" }).success,
      false,
    );
    assert.equal(
      mauticConfig.safeParse({ resource: "segment", operation: "getMany" }).success,
      true,
    );
  });

  it("requires companyname when creating a company", () => {
    const bad = mauticConfig.safeParse({
      resource: "company",
      operation: "create",
      fields: { companycity: "Berlin" },
    });
    assert.equal(bad.success, false);
    assert.equal(
      mauticConfig.safeParse({
        resource: "company",
        operation: "create",
        fields: { companyname: "Acme" },
      }).success,
      true,
    );
  });

  it("requires IDs for association operations", () => {
    assert.equal(
      mauticConfig.safeParse({
        resource: "company",
        operation: "addContact",
        companyId: "1",
      }).success,
      false,
    );
    assert.equal(
      mauticConfig.safeParse({
        resource: "email",
        operation: "sendToContact",
        emailId: "2",
        contactId: "3",
      }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["mautic.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["mautic.basic"],
    );
  });
});

describe("mautic credential", () => {
  it("normalizes base URL and validates fields", () => {
    assert.equal(normalizeBaseUrl("https://mautic.example.com/"), "https://mautic.example.com");
    assert.equal(
      normalizeBaseUrl("https://mautic.example.com/sub/"),
      "https://mautic.example.com/sub",
    );
    assert.throws(() => normalizeBaseUrl("not-a-url"), /not a valid URL/);
  });

  it("needs the right type and required fields", () => {
    assert.throws(() => mauticAccess(null), /needs a Mautic basic auth credential/);
    assert.throws(
      () =>
        mauticAccess({
          type: MAUTIC_CREDENTIAL,
          data: { baseUrl: "https://x.test", username: " ", password: "p" },
        }),
      /no "username"/,
    );
    assert.throws(
      () =>
        mauticAccess({
          type: MAUTIC_CREDENTIAL,
          data: { baseUrl: "https://x.test", username: "u", password: "" },
        }),
      /no "password"/,
    );
  });

  it("tests the credential with the contacts endpoint", async () => {
    const calls = mockFetch([{ body: { total: "0", contacts: {} } }]);
    await mauticCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/contacts");
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "1");
    assert.equal(
      headersOf(calls[0]).authorization,
      `Basic ${Buffer.from("admin:secret-pass", "utf8").toString("base64")}`,
    );
  });

  it("fails the test with the Mautic message", async () => {
    mockFetch([{ status: 401, body: { error: { message: "Bad credentials" } } }]);
    await assert.rejects(
      Promise.resolve(mauticCredential.test?.(credential as never)),
      /Bad credentials.*did not accept the credentials/,
    );
  });
});

describe("mautic requests", () => {
  it("builds contact requests", () => {
    assert.deepEqual(
      buildRequest(mauticConfig.parse({ resource: "contact", operation: "get", id: "7" })),
      { method: "GET", path: "/contacts/7" },
    );
    assert.deepEqual(
      buildRequest(
        mauticConfig.parse({
          resource: "contact",
          operation: "create",
          fields: { email: "a@example.com", firstname: "Ada" },
        }),
      ),
      { method: "POST", path: "/contacts/new", body: { email: "a@example.com", firstname: "Ada" } },
    );
    assert.deepEqual(
      buildRequest(
        mauticConfig.parse({
          resource: "contact",
          operation: "update",
          id: "7",
          fields: { firstname: "Grace" },
        }),
      ),
      { method: "PATCH", path: "/contacts/7/edit", body: { firstname: "Grace" } },
    );
    assert.deepEqual(
      buildRequest(mauticConfig.parse({ resource: "contact", operation: "delete", id: "7" })),
      { method: "DELETE", path: "/contacts/7/delete" },
    );
  });

  it("builds company requests", () => {
    assert.deepEqual(
      buildRequest(
        mauticConfig.parse({
          resource: "company",
          operation: "create",
          fields: { companyname: "Acme" },
        }),
      ),
      { method: "POST", path: "/companies/new", body: { companyname: "Acme" } },
    );
    assert.deepEqual(
      buildRequest(
        mauticConfig.parse({
          resource: "company",
          operation: "addContact",
          companyId: "10",
          contactId: "20",
        }),
      ),
      { method: "POST", path: "/companies/10/contact/20/add" },
    );
    assert.deepEqual(
      buildRequest(
        mauticConfig.parse({
          resource: "company",
          operation: "removeContact",
          companyId: "10",
          contactId: "20",
        }),
      ),
      { method: "POST", path: "/companies/10/contact/20/remove" },
    );
  });

  it("builds campaign, email, and segment requests", () => {
    assert.deepEqual(
      buildRequest(
        mauticConfig.parse({
          resource: "campaign",
          operation: "addContact",
          campaignId: "3",
          contactId: "4",
        }),
      ),
      { method: "POST", path: "/campaigns/3/contact/4/add" },
    );
    assert.deepEqual(
      buildRequest(
        mauticConfig.parse({
          resource: "email",
          operation: "sendToContact",
          emailId: "5",
          contactId: "6",
          tokens: { "{name}": "Ada" },
        }),
      ),
      { method: "POST", path: "/emails/5/contact/6/send", body: { tokens: { "{name}": "Ada" } } },
    );
    assert.deepEqual(
      buildRequest(
        mauticConfig.parse({
          resource: "email",
          operation: "sendToSegment",
          emailId: "5",
          listIds: [1, "2"],
        }),
      ),
      { method: "POST", path: "/emails/5/send", body: { listIds: [1, "2"] } },
    );
    assert.deepEqual(
      buildRequest(
        mauticConfig.parse({
          resource: "segment",
          operation: "get",
          id: "9",
        }),
      ),
      { method: "GET", path: "/segments/9" },
    );
  });

  it("builds list requests with pagination and filters", () => {
    const request = buildListRequest(
      mauticConfig.parse({
        resource: "contact",
        operation: "getMany",
        search: "ada",
        orderBy: "id",
        orderByDir: "desc",
      }),
      60,
      30,
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/contacts",
      query: { start: 60, limit: 30, search: "ada", orderBy: "id", orderByDir: "desc" },
    });
  });

  it("encodes IDs in paths", () => {
    const request = buildRequest(
      mauticConfig.parse({ resource: "contact", operation: "get", id: "a/b" }),
    );
    assert.equal(request.path, "/contacts/a%2Fb");
  });

  it("exposes segment envelope keys", () => {
    assert.deepEqual(listKeys("segment"), { singular: "list", plural: "lists" });
    assert.deepEqual(listKeys("contact"), { singular: "contact", plural: "contacts" });
  });
});

describe("mautic network calls", () => {
  it("sends basic auth and JSON body", async () => {
    const calls = mockFetch([{ body: { contact: { id: 1, email: "a@example.com" } } }]);
    const result = await run({
      resource: "contact",
      operation: "create",
      fields: { email: "a@example.com" },
    });

    assert.equal(calls[0]?.url, "https://mautic.example.com/api/contacts/new");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, basicAuth("admin", "secret-pass"));
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { email: "a@example.com" });
    assert.deepEqual(result, { port: "out", data: { contact: { id: 1, email: "a@example.com" } } });
  });

  it("paginates getMany and respects limit", async () => {
    const calls = mockFetch([{ body: { total: 2, contacts: { "1": { id: 1 }, "2": { id: 2 } } } }]);
    const result = await run({
      resource: "contact",
      operation: "getMany",
      returnAll: false,
      limit: 1,
    });
    assert.deepEqual(result, { port: "out", data: [{ id: 1 }] });
    assert.equal(calls.length, 1);
    assert.equal(urlOf(calls[0]).searchParams.get("start"), "0");
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "1");
  });

  it("paginates getMany when returnAll is true", async () => {
    const calls = mockFetch([
      { body: { total: 2, contacts: { "1": { id: 1 } } } },
      { body: { total: 2, contacts: { "2": { id: 2 } } } },
    ]);
    const result = await run({
      resource: "contact",
      operation: "getMany",
      returnAll: true,
      limit: 30,
    });
    assert.deepEqual(result, { port: "out", data: [{ id: 1 }, { id: 2 }] });
    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[1]).searchParams.get("start"), "1");
  });

  it("reads until an empty page when returnAll is true and there is no total", async () => {
    const calls = mockFetch([
      { body: { contacts: { "1": { id: 1 } } } },
      { body: { contacts: { "2": { id: 2 } } } },
      { body: { contacts: [] } },
    ]);
    const result = await run({
      resource: "contact",
      operation: "getMany",
      returnAll: true,
      limit: 30,
    });
    assert.deepEqual(result, { port: "out", data: [{ id: 1 }, { id: 2 }] });
    assert.equal(calls.length, 3);
    assert.equal(urlOf(calls[2]).searchParams.get("start"), "2");
  });

  it("stops on a repeated page when there is no total", async () => {
    const calls = mockFetch([
      { body: { contacts: { "1": { id: 1 } } } },
      { body: { contacts: { "1": { id: 1 } } } },
    ]);
    const result = await run({
      resource: "contact",
      operation: "getMany",
      returnAll: true,
      limit: 30,
    });
    assert.deepEqual(result, { port: "out", data: [{ id: 1 }] });
    assert.equal(calls.length, 2);
  });

  it("handles segment list/lists envelope quirk", async () => {
    const calls = mockFetch([{ body: { total: 1, lists: { "5": { id: 5, name: "VIP" } } } }]);
    const result = await run({
      resource: "segment",
      operation: "getMany",
      returnAll: false,
      limit: 30,
    });
    assert.deepEqual(result, { port: "out", data: [{ id: 5, name: "VIP" }] });
    assert.equal(urlOf(calls[0]).pathname, "/api/segments");
  });

  it("returns raw segment get response with list key", async () => {
    mockFetch([{ body: { list: { id: 5, name: "VIP" } } }]);
    const result = await run({ resource: "segment", operation: "get", id: "5" });
    assert.deepEqual(result, { port: "out", data: { list: { id: 5, name: "VIP" } } });
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "contact", operation: "delete", id: "7" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Mautic error shapes and status hints", async () => {
    mockFetch([{ status: 404, body: { error: { message: "Item not found", code: 404 } } }]);
    await assert.rejects(
      run({ resource: "contact", operation: "get", id: "7" }),
      /Item not found.*could not find/,
    );

    mockFetch([{ status: 400, body: { errors: [{ message: "Invalid email" }] } }]);
    await assert.rejects(
      run({ resource: "contact", operation: "create", fields: { email: "bad" } }),
      /Invalid email.*rejected the request/,
    );

    mockFetch([{ status: 401, body: { error: "invalid_grant", error_description: "Bad creds" } }]);
    await assert.rejects(
      run({ resource: "contact", operation: "get", id: "7" }),
      /Bad creds.*did not accept the credentials/,
    );
  });

  it("never leaks credentials in errors", async () => {
    mockFetch([{ status: 401, body: { error: { message: "Unauthorized" } } }]);
    await assert.rejects(
      callMautic(access, { method: "GET", path: "/contacts" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /secret-pass/);
        assert.doesNotMatch(message, /admin:secret-pass/);
        assert.match(message, /did not accept the credentials/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "contact", operation: "get", id: "7" }, null),
      /needs a Mautic basic auth credential/,
    );
  });
});

describe("mautic helpers", () => {
  it("formats errors without leaking secrets", () => {
    const error = mauticErrorOf("GET /contacts", 403, { error: { message: "Forbidden" } });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /secret-pass/);
    assert.equal(error.status, 403);
  });

  it("extracts items from object maps and arrays", () => {
    assert.deepEqual(extractItems({ contacts: { "1": { id: 1 } } }, "contacts"), [{ id: 1 }]);
    assert.deepEqual(extractItems({ items: [{ id: 1 }] }, "items"), [{ id: 1 }]);
    assert.deepEqual(extractItems(null, "contacts"), []);
  });

  it("extracts totals from number and string values", () => {
    assert.equal(extractTotal({ total: 5 }), 5);
    assert.equal(extractTotal({ total: "6" }), 6);
    assert.equal(extractTotal({}), undefined);
  });
});
