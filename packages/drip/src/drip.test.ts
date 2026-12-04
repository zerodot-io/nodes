// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { basicAuth, callDrip, callDripList, DripError, dripAccess } from "./api";
import { dripConfig } from "./config";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const API_KEY = `${"d".repeat(8)}-token`;
const ACCOUNT = "12345";
const access = { apiKey: API_KEY, accountId: ACCOUNT };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: "drip.apiToken", data: { apiKey: API_KEY, accountId: ACCOUNT } };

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
    return new Response(answer.status === 204 ? null : JSON.stringify(answer.body ?? {}), {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const _bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));

const run = async (config: Record<string, unknown>) => {
  const definition = def("drip.api");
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

const build = (config: Record<string, unknown>) => buildRequest(dripConfig.parse(config), ACCOUNT);

afterEach(() => mock.restoreAll());

describe("drip access", () => {
  it("reads the key and account from a credential", () => {
    assert.deepEqual(dripAccess(credential), access);
  });

  it("needs a Drip credential with required fields", () => {
    assert.throws(() => dripAccess(null), /Drip credential/);
    assert.throws(
      () => dripAccess({ type: "drip.apiToken", data: { accountId: "1" } }),
      /no "apiKey"/,
    );
    assert.throws(
      () => dripAccess({ type: "drip.apiToken", data: { apiKey: "k" } }),
      /no "accountId"/,
    );
  });

  it("builds Basic auth with an empty password", () => {
    assert.equal(basicAuth(access), `Basic ${Buffer.from(`${API_KEY}:`).toString("base64")}`);
  });
});

describe("drip config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      dripConfig.safeParse({ resource: "subscriber", operation: "record" }).success,
      false,
    );
    assert.equal(dripConfig.safeParse({ resource: "event", operation: "record" }).success, true);
  });
});

describe("drip request", () => {
  it("creates or updates a subscriber", () => {
    const { call } = build({
      resource: "subscriber",
      operation: "createOrUpdate",
      email: "ada@example.com",
      newEmail: "ada2@example.com",
      timeZone: "America/Los_Angeles",
      utcOffset: -480,
      ipAddress: "1.2.3.4",
      customFields: { plan: "pro" },
      tags: ["vip"],
      removeTags: ["old"],
      prospect: true,
      baseLeadScore: 10,
      euConsent: "granted",
      euConsentMessage: "I agree",
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/v2/12345/subscribers");
    assert.deepEqual(call.body, {
      subscribers: [
        {
          email: "ada@example.com",
          new_email: "ada2@example.com",
          time_zone: "America/Los_Angeles",
          utc_offset: -480,
          ip_address: "1.2.3.4",
          custom_fields: { plan: "pro" },
          tags: ["vip"],
          remove_tags: ["old"],
          prospect: true,
          base_lead_score: 10,
          eu_consent: "granted",
          eu_consent_message: "I agree",
        },
      ],
    });
  });

  it("gets a subscriber and URL-encodes the email in the path", () => {
    const { call } = build({
      resource: "subscriber",
      operation: "get",
      idOrEmail: "a+b@example.com",
    });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/v2/12345/subscribers/a%2Bb%40example.com");
  });

  it("lists subscribers with filters", () => {
    const request = build({
      resource: "subscriber",
      operation: "getMany",
      status: "active",
      tagFilter: "vip",
    });
    assert.equal(request.itemsKey, "subscribers");
    assert.deepEqual(request.call.query, { status: "active", tags: "vip" });
  });

  it("unsubscribes and deletes a subscriber", () => {
    const unsub = build({
      resource: "subscriber",
      operation: "unsubscribeAll",
      idOrEmail: "a@b.co",
    }).call;
    assert.equal(unsub.method, "POST");
    assert.equal(unsub.path, "/v2/12345/subscribers/a%40b.co/unsubscribe_all");
    const del = build({ resource: "subscriber", operation: "delete", idOrEmail: "a@b.co" }).call;
    assert.equal(del.method, "DELETE");
    assert.equal(del.path, "/v2/12345/subscribers/a%40b.co");
  });

  it("lists, applies, and removes tags", () => {
    const list = build({ resource: "tag", operation: "list" });
    assert.equal(list.itemsKey, "tags");
    assert.equal(list.call.path, "/v2/12345/tags");

    const apply = build({ resource: "tag", operation: "apply", email: "a@b.co", tag: "VIP" }).call;
    assert.equal(apply.method, "POST");
    assert.equal(apply.path, "/v2/12345/tags");
    assert.deepEqual(apply.body, { tags: [{ email: "a@b.co", tag: "VIP" }] });

    const remove = build({
      resource: "tag",
      operation: "remove",
      idOrEmail: "a@b.co",
      tag: "My Tag",
    }).call;
    assert.equal(remove.method, "DELETE");
    assert.equal(remove.path, "/v2/12345/subscribers/a%40b.co/tags/My%20Tag");
  });

  it("records an event", () => {
    const { call } = build({
      resource: "event",
      operation: "record",
      email: "a@b.co",
      action: "Signed up",
      occurredAt: "2025-01-01T00:00:00Z",
      properties: { source: "web" },
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/v2/12345/events");
    assert.deepEqual(call.body, {
      events: [
        {
          email: "a@b.co",
          action: "Signed up",
          occurred_at: "2025-01-01T00:00:00Z",
          properties: { source: "web" },
        },
      ],
    });
  });

  it("builds campaign calls", () => {
    const list = build({ resource: "campaign", operation: "list" });
    assert.equal(list.itemsKey, "campaigns");
    assert.equal(
      build({ resource: "campaign", operation: "get", campaignId: "c1" }).call.path,
      "/v2/12345/campaigns/c1",
    );
    assert.equal(
      build({ resource: "campaign", operation: "activate", campaignId: "c1" }).call.path,
      "/v2/12345/campaigns/c1/activate",
    );
    assert.equal(
      build({ resource: "campaign", operation: "pause", campaignId: "c1" }).call.path,
      "/v2/12345/campaigns/c1/pause",
    );
    const subscribe = build({
      resource: "campaign",
      operation: "subscribe",
      campaignId: "c1",
      email: "a@b.co",
      doubleOptin: true,
      startingEmailIndex: 2,
      reactivationLongTermInactive: true,
    }).call;
    assert.equal(subscribe.method, "POST");
    assert.equal(subscribe.path, "/v2/12345/campaigns/c1/subscribers");
    assert.deepEqual(subscribe.body, {
      subscribers: [
        {
          email: "a@b.co",
          double_optin: true,
          starting_email_index: 2,
          reactivate_if_removed: true,
        },
      ],
    });
  });

  it("builds workflow calls", () => {
    const list = build({ resource: "workflow", operation: "list" });
    assert.equal(list.itemsKey, "workflows");
    assert.equal(
      build({ resource: "workflow", operation: "get", workflowId: "w1" }).call.path,
      "/v2/12345/workflows/w1",
    );
    assert.equal(
      build({ resource: "workflow", operation: "activate", workflowId: "w1" }).call.path,
      "/v2/12345/workflows/w1/activate",
    );
    assert.equal(
      build({ resource: "workflow", operation: "pause", workflowId: "w1" }).call.path,
      "/v2/12345/workflows/w1/pause",
    );
    const start = build({
      resource: "workflow",
      operation: "startSubscriber",
      workflowId: "w1",
      email: "a@b.co",
    }).call;
    assert.equal(start.method, "POST");
    assert.equal(start.path, "/v2/12345/workflows/w1/subscribers");
    assert.deepEqual(start.body, { subscribers: [{ email: "a@b.co" }] });
    const remove = build({
      resource: "workflow",
      operation: "removeSubscriber",
      workflowId: "w1",
      idOrEmail: "a+b@b.co",
    }).call;
    assert.equal(remove.method, "DELETE");
    assert.equal(remove.path, "/v2/12345/workflows/w1/subscribers/a%2Bb%40b.co");
  });

  it("rejects missing required fields", () => {
    assert.throws(() => build({ resource: "subscriber", operation: "get" }), /needs "idOrEmail"/);
    assert.throws(
      () => build({ resource: "tag", operation: "apply", email: "a@b.co" }),
      /needs "tag"/,
    );
    assert.throws(
      () => build({ resource: "event", operation: "record", email: "a@b.co" }),
      /needs "action"/,
    );
    assert.throws(() => build({ resource: "campaign", operation: "get" }), /needs "campaignId"/);
  });
});

describe("drip api", () => {
  it("sends Basic auth, JSON, and User-Agent", async () => {
    const calls = mockFetch([{ body: { subscribers: [] } }]);
    await callDrip(access, { method: "GET", path: "/v2/12345/subscribers" }, options);
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, basicAuth(access));
    assert.equal(headers["user-agent"], "zerodot");
    assert.equal(headers.accept, "application/json");
  });

  it("returns an empty object for 204", async () => {
    mockFetch([{ status: 204 }]);
    const data = await callDrip(
      access,
      { method: "POST", path: "/v2/12345/events", body: { events: [] } },
      options,
    );
    assert.deepEqual(data, {});
  });

  it("reports 429 with Retry-After and does not leak the key", async () => {
    mockFetch([
      {
        status: 429,
        headers: { "retry-after": "3" },
        body: { errors: [{ message: "slow down" }] },
      },
    ]);
    await assert.rejects(
      callDrip(access, { method: "GET", path: "/v2/12345/tags" }, options),
      (error: unknown) => {
        assert.ok(error instanceof DripError);
        assert.equal(error.status, 429);
        assert.equal(error.retryAfter, 3);
        assert.match(error.message, /Try again in 3 seconds/);
        assert.ok(!error.message.includes(API_KEY));
        return true;
      },
    );
  });

  it("reports 403 and 422 error shapes", async () => {
    mockFetch([
      { status: 403, body: { errors: [{ code: "authorization_error", message: "Forbidden" }] } },
    ]);
    await assert.rejects(
      callDrip(access, { method: "GET", path: "/v2/12345/tags" }, options),
      /Forbidden/,
    );

    mockFetch([{ status: 422, body: { errors: [{ attribute: "email", message: "is invalid" }] } }]);
    await assert.rejects(
      callDrip(access, { method: "POST", path: "/v2/12345/subscribers", body: {} }, options),
      (error: unknown) => {
        assert.ok(error instanceof DripError);
        assert.equal(error.status, 422);
        assert.match(error.message, /email: is invalid/);
        return true;
      },
    );
  });

  it("paginates with page/per_page and meta.total_pages", async () => {
    const calls = mockFetch([
      { body: { subscribers: [{ id: "1" }], meta: { total_pages: 2 } } },
      { body: { subscribers: [{ id: "2" }], meta: { total_pages: 2 } } },
    ]);
    const items = await callDripList(
      access,
      { method: "GET", path: "/v2/12345/subscribers" },
      "subscribers",
      null,
      options,
    );
    assert.deepEqual(items, [{ id: "1" }, { id: "2" }]);
    assert.equal(new URL(calls[0]?.url ?? "").searchParams.get("page"), "1");
    assert.equal(new URL(calls[0]?.url ?? "").searchParams.get("per_page"), "1000");
    assert.equal(new URL(calls[1]?.url ?? "").searchParams.get("page"), "2");
  });

  it("keeps per_page the same on every page when the limit is not a multiple of 1000", async () => {
    const page = (start: number, count: number) => ({
      subscribers: Array.from({ length: count }, (_, i) => ({ id: String(start + i) })),
      meta: { total_pages: 2 },
    });
    const calls = mockFetch([{ body: page(1, 1000) }, { body: page(1001, 1000) }]);
    const items = await callDripList(
      access,
      { method: "GET", path: "/v2/12345/subscribers" },
      "subscribers",
      1500,
      options,
    );
    assert.equal(items.length, 1500);
    assert.equal((items[1499] as { id: string }).id, "1500");
    assert.equal(calls.length, 2);
    for (const call of calls) {
      assert.equal(new URL(call.url).searchParams.get("per_page"), "1000");
    }
    assert.equal(new URL(calls[1]?.url ?? "").searchParams.get("page"), "2");
  });

  it("stops at the limit", async () => {
    const calls = mockFetch([
      { body: { tags: [{ name: "a" }, { name: "b" }], meta: { total_pages: 5 } } },
    ]);
    const items = await callDripList(
      access,
      { method: "GET", path: "/v2/12345/tags" },
      "tags",
      1,
      options,
    );
    assert.deepEqual(items, [{ name: "a" }]);
    assert.equal(calls.length, 1);
    assert.equal(new URL(calls[0]?.url ?? "").searchParams.get("per_page"), "1");
  });
});

describe("drip node", () => {
  it("returns success for a 204 response", async () => {
    const calls = mockFetch([{ status: 204 }]);
    const result = await run({
      resource: "event",
      operation: "record",
      email: "a@b.co",
      action: "Signed up",
    });
    assert.deepEqual(result, { port: "out", data: { success: true } });
    assert.equal(calls[0]?.url, "https://api.getdrip.com/v2/12345/events");
  });

  it("returns success for a 201 empty object tag apply", async () => {
    mockFetch([{ status: 201, body: {} }]);
    const result = await run({ resource: "tag", operation: "apply", email: "a@b.co", tag: "VIP" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("lists subscribers through the node", async () => {
    mockFetch([{ body: { subscribers: [{ id: "s1" }], meta: { total_pages: 1 } } }]);
    const result = await run({ resource: "subscriber", operation: "getMany", limit: 10 });
    assert.deepEqual(result, { port: "out", data: [{ id: "s1" }] });
  });
});

describe("drip credential", () => {
  it("tests with the account endpoint and declares secretFields", async () => {
    const calls = mockFetch([{ body: { accounts: [{ id: "12345" }] } }]);
    await credentialTypes[0]?.test?.(credential as never);
    assert.equal(calls[0]?.url, "https://api.getdrip.com/v2/accounts/12345");
    assert.deepEqual(credentialTypes[0]?.secretFields, ["apiKey"]);
    assert.equal(credentialTypes[0]?.type, "drip.apiToken");
  });
});
