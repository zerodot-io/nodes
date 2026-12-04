// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  basicAuth,
  callFreshdesk,
  callFreshdeskList,
  FRESHDESK_CREDENTIAL,
  freshdeskAccess,
  freshdeskBaseUrl,
  freshdeskErrorOf,
} from "./api";
import { freshdeskConfig } from "./config";
import { freshdeskCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "https://acme.freshdesk.com/api/v2", apiKey: "fd-key" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: FRESHDESK_CREDENTIAL,
  data: { domain: "acme.freshdesk.com", apiKey: "fd-key" },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; headers?: Record<string, string>; text?: string };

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
  const definition = def("freshdesk.api");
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

describe("freshdesk package", () => {
  it("exports the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["freshdesk.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      [FRESHDESK_CREDENTIAL],
    );
  });
});

describe("freshdesk config", () => {
  it("rejects operation/resource mismatch", () => {
    assert.equal(
      freshdeskConfig.safeParse({ resource: "ticket", operation: "unknown" as never }).success,
      false,
    );
  });

  it("requires ticket create fields", () => {
    assert.equal(
      freshdeskConfig.safeParse({ resource: "ticket", operation: "create" }).success,
      false,
    );
    assert.equal(
      freshdeskConfig.safeParse({
        resource: "ticket",
        operation: "create",
        subject: "Help",
        email: "user@example.com",
      }).success,
      true,
    );
    assert.equal(
      freshdeskConfig.safeParse({
        resource: "ticket",
        operation: "create",
        subject: "Help",
        requesterId: 12,
      }).success,
      true,
    );
  });

  it("requires contact and company create name", () => {
    assert.equal(
      freshdeskConfig.safeParse({ resource: "contact", operation: "create" }).success,
      false,
    );
    assert.equal(
      freshdeskConfig.safeParse({ resource: "company", operation: "create" }).success,
      false,
    );
    assert.equal(
      freshdeskConfig.safeParse({ resource: "contact", operation: "create", name: "Ada" }).success,
      true,
    );
  });
});

describe("freshdesk credential", () => {
  it("normalizes domain to api base url", () => {
    assert.equal(freshdeskBaseUrl("acme"), "https://acme.freshdesk.com/api/v2");
    assert.equal(freshdeskBaseUrl("acme.freshdesk.com"), "https://acme.freshdesk.com/api/v2");
    assert.equal(
      freshdeskBaseUrl("https://acme.freshdesk.com/"),
      "https://acme.freshdesk.com/api/v2",
    );
    assert.equal(
      freshdeskBaseUrl("https://acme.freshdesk.com/api/v2"),
      "https://acme.freshdesk.com/api/v2",
    );
  });

  it("requires domain and api key", () => {
    assert.throws(() => freshdeskAccess(null), /needs a Freshdesk credential/);
    assert.throws(
      () => freshdeskAccess({ type: FRESHDESK_CREDENTIAL, data: { domain: "acme", apiKey: "" } }),
      /no "apiKey"/,
    );
    assert.throws(
      () => freshdeskAccess({ type: FRESHDESK_CREDENTIAL, data: { domain: "", apiKey: "k" } }),
      /no "domain"/,
    );
  });

  it("tests credential with GET /agents/me", async () => {
    const calls = mockFetch([{ body: { id: 1 } }]);
    await freshdeskCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).toString(), "https://acme.freshdesk.com/api/v2/agents/me");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0]).authorization, basicAuth("fd-key"));
  });
});

describe("freshdesk api", () => {
  it("builds basic auth as apiKey:X", () => {
    assert.equal(basicAuth("abc"), `Basic ${Buffer.from("abc:X").toString("base64")}`);
  });

  it("formats errors without leaking api key", () => {
    const error = freshdeskErrorOf(
      "GET /tickets",
      400,
      {
        description: "Validation failed",
        errors: [{ field: "email", message: "invalid", code: "invalid_value" }],
      },
      undefined,
    );
    assert.match(error.message, /Validation failed/);
    assert.match(error.message, /email: invalid: invalid_value/);
    assert.doesNotMatch(error.message, /fd-key/);
  });

  it("includes retry-after on 429", async () => {
    mockFetch([
      { status: 429, body: { description: "Rate limit" }, headers: { "retry-after": "30" } },
    ]);
    await assert.rejects(
      callFreshdesk(access, { method: "GET", path: "/tickets" }, options),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /Retry after 30s/);
        return true;
      },
    );
  });
});

describe("freshdesk request builder", () => {
  it("builds ticket create request", () => {
    const request = buildRequest(
      freshdeskConfig.parse({
        resource: "ticket",
        operation: "create",
        subject: "Help",
        email: "u@example.com",
        priority: 3,
        status: 2,
        source: 1,
        description: "<p>x</p>",
        ticketCustomFields: { cf_a: "1" },
      }),
    );
    assert.deepEqual(request.call, {
      method: "POST",
      path: "/tickets",
      body: {
        subject: "Help",
        email: "u@example.com",
        description: "<p>x</p>",
        status: 2,
        priority: 3,
        source: 1,
        custom_fields: { cf_a: "1" },
      },
    });
  });

  it("builds ticket list with include description and pagination", () => {
    const request = buildRequest(
      freshdeskConfig.parse({
        resource: "ticket",
        operation: "list",
        page: 2,
        perPage: 50,
        includeDescription: true,
        returnAll: false,
        limit: 10,
      }),
    );
    assert.equal(request.call.method, "GET");
    assert.equal(request.call.path, "/tickets");
    assert.deepEqual(request.call.query, { page: 2, per_page: 50, include: "description" });
    assert.deepEqual(request.list, { limit: 10, maxPages: 300 });
  });

  it("builds contact and company requests", () => {
    const contact = buildRequest(
      freshdeskConfig.parse({
        resource: "contact",
        operation: "update",
        contactId: 5,
        name: "Ada",
        email: "ada@example.com",
        contactCompanyId: 7,
      }),
    );
    assert.deepEqual(contact.call, {
      method: "PUT",
      path: "/contacts/5",
      body: { name: "Ada", email: "ada@example.com", company_id: 7 },
    });

    const company = buildRequest(
      freshdeskConfig.parse({
        resource: "company",
        operation: "create",
        name: "Acme",
        domains: ["acme.com"],
      }),
    );
    assert.deepEqual(company.call, {
      method: "POST",
      path: "/companies",
      body: { name: "Acme", domains: ["acme.com"] },
    });
  });
});

describe("freshdesk update fields", () => {
  it("shows subject for ticket update without requiring it, and sends it", () => {
    const meta = freshdeskConfig.shape.subject.meta() as {
      showWhen?: { resource: string[]; operation: string[] }[];
      requiredWhen?: unknown;
      requiredWhenShown?: boolean;
    };
    assert.deepEqual(meta.showWhen, [{ resource: ["ticket"], operation: ["create", "update"] }]);
    assert.deepEqual(meta.requiredWhen, { resource: ["ticket"], operation: ["create"] });
    assert.equal(meta.requiredWhenShown, undefined);
    const request = buildRequest(
      freshdeskConfig.parse({
        resource: "ticket",
        operation: "update",
        ticketId: 7,
        subject: "New subject",
        description: "<p>x</p>",
      }),
    );
    assert.deepEqual(request.call.body, { subject: "New subject", description: "<p>x</p>" });
  });

  it("does not clear company domains when the list is empty", () => {
    const request = buildRequest(
      freshdeskConfig.parse({
        resource: "company",
        operation: "update",
        companyId: 3,
        domains: [],
      }),
    );
    assert.deepEqual(request.call.body, {});
  });
});

describe("freshdesk list pagination", () => {
  it("follows Link next header", async () => {
    const calls = mockFetch([
      {
        body: [{ id: 1 }],
        headers: { link: '<https://acme.freshdesk.com/api/v2/tickets?page=2>; rel="next"' },
      },
      { body: [{ id: 2 }], headers: {} },
    ]);
    const items = await callFreshdeskList(
      access,
      { method: "GET", path: "/tickets", query: { page: 1, per_page: 1 } },
      null,
      options,
      300,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }]);
    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[1]).searchParams.get("page"), "2");
  });

  it("respects limit", async () => {
    const calls = mockFetch([
      { body: [{ id: 1 }, { id: 2 }], headers: { link: '<next>; rel="next"' } },
      { body: [{ id: 3 }, { id: 4 }], headers: { link: '<next>; rel="next"' } },
    ]);
    const items = await callFreshdeskList(
      access,
      { method: "GET", path: "/tickets", query: { per_page: 2 } },
      3,
      options,
      300,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }, { id: 3 }]);
    assert.equal(calls.length, 2);
  });

  it("keeps per_page the same on the last page of a limit", async () => {
    const page = (start: number) => ({
      body: Array.from({ length: 30 }, (_, i) => ({ id: start + i })),
      headers: { link: '<next>; rel="next"' },
    });
    const calls = mockFetch([page(1), page(31), page(61), { body: [{ id: 91 }] }]);
    const items = await callFreshdeskList(
      access,
      { method: "GET", path: "/tickets", query: { page: 1, per_page: 30 } },
      100,
      options,
      300,
    );
    assert.equal(items.length, 91);
    assert.equal(calls.length, 4);
    for (const call of calls) {
      assert.equal(urlOf(call).searchParams.get("per_page"), "30");
    }
    assert.deepEqual(
      calls.map((call) => urlOf(call).searchParams.get("page")),
      ["1", "2", "3", "4"],
    );
  });

  it("caps returnAll at max pages", async () => {
    const answers: Answer[] = Array.from({ length: 5 }, (_, i) => ({
      body: [{ id: i + 1 }],
      headers: { link: '<next>; rel="next"' },
    }));
    const calls = mockFetch(answers);
    const items = await callFreshdeskList(
      access,
      { method: "GET", path: "/tickets", query: { per_page: 1 } },
      null,
      options,
      3,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }, { id: 3 }]);
    assert.equal(calls.length, 3);
  });
});

describe("freshdesk node run", () => {
  it("runs get and create", async () => {
    const calls = mockFetch([{ body: { id: 10, subject: "Help" } }, { body: { id: 11 } }]);
    const got = await run({ resource: "ticket", operation: "get", ticketId: 10 });
    assert.deepEqual(got, { port: "out", data: { id: 10, subject: "Help" } });
    assert.equal(urlOf(calls[0]).pathname, "/api/v2/tickets/10");

    const created = await run({
      resource: "ticket",
      operation: "create",
      subject: "Help",
      email: "u@example.com",
    });
    assert.deepEqual(created, { port: "out", data: { id: 11 } });
    assert.equal(calls[1]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[1]), { subject: "Help", email: "u@example.com" });
  });

  it("runs list with returnAll", async () => {
    mockFetch([
      { body: [{ id: 1 }], headers: { link: '<next>; rel="next"' } },
      { body: [{ id: 2 }] },
    ]);
    const result = await run({
      resource: "contact",
      operation: "list",
      returnAll: true,
      page: 1,
      perPage: 1,
    });
    assert.deepEqual(result, { port: "out", data: [{ id: 1 }, { id: 2 }] });
  });
});
