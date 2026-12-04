// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  buildUrl,
  callZendesk,
  collectCursor,
  collectSearch,
  normalizeSubdomain,
  ZENDESK_CREDENTIAL,
  zendeskAccess,
  zendeskErrorOf,
} from "./api";
import { zendeskConfig } from "./config";
import { zendeskCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { subdomain: "acme", email: "agent@example.com", apiToken: "secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: ZENDESK_CREDENTIAL,
  data: { subdomain: "acme", email: "agent@example.com", apiToken: "secret-token" },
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
  const definition = def("zendesk.api");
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

describe("zendesk config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      zendeskConfig.safeParse({ resource: "ticket", operation: "unknown" }).success,
      false,
    );
    assert.equal(zendeskConfig.safeParse({ resource: "user", operation: "list" }).success, true);
  });

  it("requires IDs and create fields", () => {
    assert.equal(zendeskConfig.safeParse({ resource: "ticket", operation: "get" }).success, false);
    assert.equal(
      zendeskConfig.safeParse({ resource: "ticket", operation: "create", subject: "Help" }).success,
      false,
    );
    assert.equal(
      zendeskConfig.safeParse({
        resource: "ticket",
        operation: "create",
        subject: "Help",
        commentBody: "Need help",
      }).success,
      true,
    );
    assert.equal(
      zendeskConfig.safeParse({ resource: "user", operation: "create", name: "Ada" }).success,
      true,
    );
    assert.equal(
      zendeskConfig.safeParse({ resource: "organization", operation: "create" }).success,
      false,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["zendesk.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["zendesk.apiToken"],
    );
  });
});

describe("zendesk credential and access", () => {
  it("normalizes subdomains", () => {
    assert.equal(normalizeSubdomain("acme"), "acme");
    assert.equal(normalizeSubdomain("https://acme.zendesk.com"), "acme");
    assert.equal(normalizeSubdomain("acme.zendesk.com/agent"), "acme");
    assert.throws(() => normalizeSubdomain("bad subdomain"), /subdomain/);
  });

  it("needs the right type and fields", () => {
    assert.throws(() => zendeskAccess(null), /needs a Zendesk API token credential/);
    assert.throws(
      () =>
        zendeskAccess({
          type: ZENDESK_CREDENTIAL,
          data: { subdomain: "acme", email: "a@b.com", apiToken: " " },
        }),
      /no "apiToken"/,
    );
  });

  it("builds URLs from the subdomain", () => {
    assert.equal(
      buildUrl({ subdomain: "acme" }, "/api/v2/users/me.json"),
      "https://acme.zendesk.com/api/v2/users/me.json",
    );
  });

  it("tests the credential with the users/me endpoint", async () => {
    const calls = mockFetch([{ body: { user: { id: 1 } } }]);
    await zendeskCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/v2/users/me.json");
    assert.equal(
      headersOf(calls[0]).authorization,
      `Basic ${Buffer.from("agent@example.com/token:secret-token").toString("base64")}`,
    );
  });

  it("fails the test with the Zendesk message", async () => {
    mockFetch([{ status: 401, body: { error: "Couldn't authenticate you" } }]);
    await assert.rejects(
      Promise.resolve(zendeskCredential.test?.(credential as never)),
      /Couldn't authenticate you.*did not accept the credentials/,
    );
  });
});

describe("zendesk requests", () => {
  it("creates a ticket", () => {
    const request = buildRequest(
      zendeskConfig.parse({
        resource: "ticket",
        operation: "create",
        subject: "Help",
        commentBody: "Need help",
        priority: "high",
        ticketType: "question",
        status: "new",
        requesterId: 10,
        assigneeId: 20,
        tags: ["api", "urgent"],
        customFields: [{ id: 1, value: "x" }],
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/v2/tickets.json",
      body: {
        ticket: {
          subject: "Help",
          comment: { body: "Need help" },
          priority: "high",
          type: "question",
          status: "new",
          requester_id: 10,
          assignee_id: 20,
          tags: ["api", "urgent"],
          custom_fields: [{ id: 1, value: "x" }],
        },
      },
    });
  });

  it("gets, updates, and lists tickets", () => {
    assert.deepEqual(
      buildRequest(zendeskConfig.parse({ resource: "ticket", operation: "get", id: 42 })),
      { method: "GET", path: "/api/v2/tickets/42.json" },
    );
    assert.deepEqual(
      buildRequest(
        zendeskConfig.parse({
          resource: "ticket",
          operation: "update",
          id: 42,
          status: "solved",
          commentBody: "Done",
        }),
      ),
      {
        method: "PUT",
        path: "/api/v2/tickets/42.json",
        body: { ticket: { status: "solved", comment: { body: "Done" } } },
      },
    );
    assert.deepEqual(buildRequest(zendeskConfig.parse({ resource: "ticket", operation: "list" })), {
      method: "GET",
      path: "/api/v2/tickets.json",
    });
  });

  it("builds search requests", () => {
    assert.deepEqual(
      buildRequest(
        zendeskConfig.parse({ resource: "ticket", operation: "search", query: "status:open" }),
      ),
      { method: "GET", path: "/api/v2/search.json", query: { query: "type:ticket status:open" } },
    );
    assert.deepEqual(
      buildRequest(
        zendeskConfig.parse({
          resource: "ticket",
          operation: "search",
          query: "type:ticket status:open",
        }),
      ),
      { method: "GET", path: "/api/v2/search.json", query: { query: "type:ticket status:open" } },
    );
    assert.deepEqual(
      buildRequest(zendeskConfig.parse({ resource: "user", operation: "search", query: "ada" })),
      { method: "GET", path: "/api/v2/users/search.json", query: { query: "ada" } },
    );
    assert.deepEqual(
      buildRequest(
        zendeskConfig.parse({ resource: "organization", operation: "search", query: "Acme" }),
      ),
      { method: "GET", path: "/api/v2/organizations/search.json", query: { name: "Acme" } },
    );
  });

  it("creates and updates users and organizations", () => {
    assert.deepEqual(
      buildRequest(
        zendeskConfig.parse({
          resource: "user",
          operation: "create",
          name: "Ada",
          email: "ada@example.com",
          role: "agent",
          verified: true,
          organizationId: 7,
          phone: "+1-555-0100",
        }),
      ),
      {
        method: "POST",
        path: "/api/v2/users.json",
        body: {
          user: {
            name: "Ada",
            email: "ada@example.com",
            role: "agent",
            verified: true,
            organization_id: 7,
            phone: "+1-555-0100",
          },
        },
      },
    );
    assert.deepEqual(
      buildRequest(
        zendeskConfig.parse({
          resource: "organization",
          operation: "update",
          id: 7,
          name: "Acme",
          domainNames: ["acme.com"],
          details: "Details",
          notes: "Notes",
        }),
      ),
      {
        method: "PUT",
        path: "/api/v2/organizations/7.json",
        body: {
          organization: {
            name: "Acme",
            domain_names: ["acme.com"],
            details: "Details",
            notes: "Notes",
          },
        },
      },
    );
  });
});

describe("zendesk network calls", () => {
  it("sends basic auth and JSON body", async () => {
    const calls = mockFetch([{ body: { ticket: { id: 1, subject: "Help" } } }]);
    const result = await run({
      resource: "ticket",
      operation: "create",
      subject: "Help",
      commentBody: "Need help",
    });

    assert.equal(calls[0]?.url, "https://acme.zendesk.com/api/v2/tickets.json");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(
      headersOf(calls[0]).authorization,
      `Basic ${Buffer.from("agent@example.com/token:secret-token").toString("base64")}`,
    );
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), {
      ticket: { subject: "Help", comment: { body: "Need help" } },
    });
    assert.deepEqual(result, { port: "out", data: { id: 1, subject: "Help" } });
  });

  it("runs get and update operations", async () => {
    const calls = mockFetch([
      { body: { user: { id: 2, name: "Ada" } } },
      { body: { organization: { id: 3, name: "Acme" } } },
    ]);

    assert.deepEqual(await run({ resource: "user", operation: "get", id: 2 }), {
      port: "out",
      data: { id: 2, name: "Ada" },
    });
    assert.deepEqual(
      await run({ resource: "organization", operation: "update", id: 3, name: "Acme" }),
      { port: "out", data: { id: 3, name: "Acme" } },
    );

    assert.equal(urlOf(calls[0]).pathname, "/api/v2/users/2.json");
    assert.equal(calls[1]?.init.method, "PUT");
    assert.equal(urlOf(calls[1]).pathname, "/api/v2/organizations/3.json");
  });

  it("lists with cursor pagination", async () => {
    const calls = mockFetch([
      {
        body: {
          tickets: [{ id: 1 }],
          meta: { has_more: true, after_cursor: "cursor-1" },
          links: {
            next: "https://acme.zendesk.com/api/v2/tickets.json?page[after]=cursor-1&page[size]=100",
          },
        },
      },
      {
        body: {
          tickets: [{ id: 2 }],
          meta: { has_more: false, after_cursor: "cursor-2" },
          links: { next: null },
        },
      },
    ]);

    const result = await run({ resource: "ticket", operation: "list", returnAll: true });
    assert.deepEqual(result, { port: "out", data: { tickets: [{ id: 1 }, { id: 2 }] } });
    assert.equal(urlOf(calls[0]).searchParams.get("page[size]"), "100");
    assert.equal(urlOf(calls[1]).searchParams.get("page[after]"), "cursor-1");
  });

  it("lists with next_page fallback", async () => {
    const calls = mockFetch([
      {
        body: {
          users: [{ id: 1 }],
          next_page: "https://acme.zendesk.com/api/v2/users.json?page=2",
        },
      },
      { body: { users: [{ id: 2 }], next_page: null } },
    ]);

    const result = await run({ resource: "user", operation: "list", returnAll: true });
    assert.deepEqual(result, { port: "out", data: { users: [{ id: 1 }, { id: 2 }] } });
    assert.equal(calls[1]?.url, "https://acme.zendesk.com/api/v2/users.json?page=2");
  });

  it("searches tickets and follows next_page", async () => {
    const calls = mockFetch([
      {
        body: {
          results: [{ id: 1 }],
          next_page:
            "https://acme.zendesk.com/api/v2/search.json?page=2&query=type%3Aticket+status%3Aopen",
        },
      },
      { body: { results: [{ id: 2 }], next_page: null } },
    ]);

    const result = await run({
      resource: "ticket",
      operation: "search",
      query: "status:open",
      returnAll: true,
    });
    assert.deepEqual(result, { port: "out", data: { results: [{ id: 1 }, { id: 2 }] } });
    assert.equal(urlOf(calls[0]).pathname, "/api/v2/search.json");
    assert.equal(urlOf(calls[0]).searchParams.get("query"), "type:ticket status:open");
  });

  it("reads users and organizations from their search answers", async () => {
    mockFetch([{ body: { users: [{ id: 1 }], next_page: null } }]);
    const users = await run({ resource: "user", operation: "search", query: "ada" });
    assert.deepEqual(users, { port: "out", data: { results: [{ id: 1 }] } });

    mockFetch([{ body: { organizations: [{ id: 2 }], next_page: null } }]);
    const orgs = await run({ resource: "organization", operation: "search", query: "acme" });
    assert.deepEqual(orgs, { port: "out", data: { results: [{ id: 2 }] } });
  });

  it("does not send the auth header to a next page URL on another host", async () => {
    const calls = mockFetch([
      {
        body: {
          results: [{ id: 1 }],
          next_page: "https://evil.example.com/api/v2/search.json?page=2",
        },
      },
    ]);
    await assert.rejects(
      collectSearch(
        access,
        { method: "GET", path: "/api/v2/search.json", query: { query: "status:open" } },
        "results",
        options,
        null,
      ),
      /another host/,
    );
    assert.equal(calls.length, 1);
  });

  it("retries a 429 on a next page URL", async () => {
    const calls = mockFetch([
      {
        body: {
          results: [{ id: 1 }],
          next_page: "https://acme.zendesk.com/api/v2/search.json?page=2",
        },
      },
      { status: 429, body: { error: "Rate limited" }, headers: { "retry-after": "0" } },
      { body: { results: [{ id: 2 }], next_page: null } },
    ]);
    const items = await collectSearch(
      access,
      { method: "GET", path: "/api/v2/search.json", query: { query: "status:open" } },
      "results",
      options,
      null,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }]);
    assert.equal(calls.length, 3);
  });

  it("retries a small 429", async () => {
    const calls = mockFetch([
      { status: 429, body: { error: "Rate limited" }, headers: { "retry-after": "0" } },
      { body: { ticket: { id: 1 } } },
    ]);

    const result = await run({ resource: "ticket", operation: "get", id: 1 });
    assert.deepEqual(result, { port: "out", data: { id: 1 } });
    assert.equal(calls.length, 2);
  });

  it("maps Zendesk errors and hints", async () => {
    mockFetch([{ status: 403, body: { error: "Forbidden" } }]);
    await assert.rejects(
      run({ resource: "ticket", operation: "get", id: 1 }),
      /Forbidden.*denied this action/,
    );

    mockFetch([
      {
        status: 422,
        body: { description: "RecordInvalid", details: { base: [{ description: "Bad" }] } },
      },
    ]);
    await assert.rejects(
      run({ resource: "ticket", operation: "get", id: 1 }),
      /RecordInvalid.*rejected the request/,
    );

    mockFetch([{ status: 429, body: { error: "Rate limited" }, headers: { "retry-after": "30" } }]);
    await assert.rejects(run({ resource: "ticket", operation: "get", id: 1 }), /rate limit/i);
  });

  it("never leaks the API token in errors", async () => {
    mockFetch([{ status: 401, body: { error: "Couldn't authenticate you" } }]);
    await assert.rejects(
      callZendesk(access, { method: "GET", path: "/api/v2/users/me.json" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /secret-token/);
        assert.match(message, /did not accept the credentials/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "ticket", operation: "get", id: 1 }, null),
      /needs a Zendesk API token credential/,
    );
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "ticket", operation: "update", id: 1, status: "solved" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });
});

describe("zendesk helpers", () => {
  it("formats errors without leaking secrets", () => {
    const error = zendeskErrorOf("GET /api/v2/users/me.json", 403, { error: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /secret-token/);
    assert.equal(error.status, 403);
  });

  it("collects cursor pages directly", async () => {
    mockFetch([
      {
        body: {
          tickets: [{ id: 1 }],
          meta: { has_more: true, after_cursor: "c1" },
          links: { next: "x" },
        },
      },
      {
        body: {
          tickets: [{ id: 2 }],
          meta: { has_more: false, after_cursor: "c2" },
          links: { next: null },
        },
      },
    ]);
    const items = await collectCursor(access, "/api/v2/tickets.json", "tickets", {}, options, null);
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }]);
  });

  it("collects search pages directly", async () => {
    mockFetch([
      {
        body: {
          results: [{ id: 1 }],
          next_page: "https://acme.zendesk.com/api/v2/search.json?page=2",
        },
      },
      { body: { results: [{ id: 2 }], next_page: null } },
    ]);
    const items = await collectSearch(
      access,
      { method: "GET", path: "/api/v2/search.json", query: { query: "type:ticket status:open" } },
      "results",
      options,
      null,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }]);
  });
});

describe("zendesk required fields", () => {
  it("marks subject, comment body, and name as required for create only", () => {
    for (const key of ["subject", "commentBody", "name"] as const) {
      const meta = zendeskConfig.shape[key].meta() as {
        requiredWhen?: unknown;
        requiredWhenShown?: boolean;
      };
      assert.deepEqual(meta.requiredWhen, { operation: ["create"] });
      assert.equal(meta.requiredWhenShown, undefined);
    }
  });
});
