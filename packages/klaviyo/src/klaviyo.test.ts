// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callKlaviyo, callKlaviyoList, DEFAULT_REVISION, KlaviyoError, klaviyoAccess } from "./api";
import { klaviyoConfig } from "./config";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
// Made at run time, so a secret scanner does not see a key-like text.
const API_KEY = ["pk", "live", "a".repeat(24)].join("_");
const access = { apiKey: API_KEY, revision: DEFAULT_REVISION };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: "klaviyo.privateKey",
  data: { apiKey: API_KEY, revision: DEFAULT_REVISION },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; headers?: Record<string, string> };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const body = answer.status === 204 ? null : JSON.stringify(answer.body ?? {});
    return new Response(body, { status: answer.status ?? 200, headers: answer.headers });
  });
  return calls;
}

const _bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));

const run = async (config: Record<string, unknown>) => {
  const definition = def("klaviyo.api");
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

const build = (config: Record<string, unknown>) => buildRequest(klaviyoConfig.parse(config));

afterEach(() => mock.restoreAll());

describe("klaviyo access", () => {
  it("reads the key and revision from the credential", () => {
    assert.deepEqual(klaviyoAccess(credential), access);
    assert.deepEqual(
      klaviyoAccess({ type: "klaviyo.privateKey", data: { apiKey: API_KEY } }),
      access,
    );
  });

  it("needs a Klaviyo credential with a key", () => {
    assert.throws(() => klaviyoAccess(null), /Klaviyo credential/);
    assert.throws(() => klaviyoAccess({ type: "klaviyo.privateKey", data: {} }), /no "apiKey"/);
  });
});

describe("klaviyo config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      klaviyoConfig.safeParse({ resource: "profile", operation: "addProfiles" }).success,
      false,
    );
    assert.equal(
      klaviyoConfig.safeParse({ resource: "campaign", operation: "getMany" }).success,
      true,
    );
  });

  it("has a label for each resource and operation", () => {
    const meta = (klaviyoConfig.shape.resource as { meta(): unknown }).meta() as {
      labels?: Record<string, string>;
    };
    for (const value of ["profile", "list", "event", "campaign"]) {
      assert.ok(meta.labels?.[value], value);
    }
  });
});

describe("klaviyo request", () => {
  it("builds profile calls", () => {
    const create = build({
      resource: "profile",
      operation: "create",
      email: "ada@example.com",
      firstName: "Ada",
      profileProperties: { plan: "pro" },
    }).call;
    assert.equal(create.method, "POST");
    assert.equal(create.path, "/api/profiles");
    assert.deepEqual(create.body, {
      data: {
        type: "profile",
        attributes: { email: "ada@example.com", first_name: "Ada", properties: { plan: "pro" } },
      },
    });

    const update = build({
      resource: "profile",
      operation: "update",
      profileId: "P1",
      lastName: "Lovelace",
    }).call;
    assert.equal(update.method, "PATCH");
    assert.equal(update.path, "/api/profiles/P1");
    assert.deepEqual(update.body, {
      data: { type: "profile", id: "P1", attributes: { last_name: "Lovelace" } },
    });

    const get = build({ resource: "profile", operation: "get", profileId: "P1" });
    assert.equal(get.call.method, "GET");
    assert.equal(get.call.path, "/api/profiles/P1");

    const list = build({ resource: "profile", operation: "getMany" });
    assert.equal(list.list, true);
    assert.equal(list.call.path, "/api/profiles");
  });

  it("builds list calls", () => {
    const create = build({ resource: "list", operation: "create", listName: "Newsletter" }).call;
    assert.deepEqual(create.body, { data: { type: "list", attributes: { name: "Newsletter" } } });

    const add = build({
      resource: "list",
      operation: "addProfiles",
      listId: "L1",
      profileIds: "P1, P2",
    }).call;
    assert.equal(add.method, "POST");
    assert.equal(add.path, "/api/lists/L1/relationships/profiles");
    assert.deepEqual(add.body, {
      data: [
        { type: "profile", id: "P1" },
        { type: "profile", id: "P2" },
      ],
    });

    const remove = build({
      resource: "list",
      operation: "removeProfiles",
      listId: "L1",
      profileIds: "P1",
    }).call;
    assert.equal(remove.method, "DELETE");
    assert.equal(remove.path, "/api/lists/L1/relationships/profiles");
  });

  it("builds event calls", () => {
    const create = build({
      resource: "event",
      operation: "create",
      metricName: "Placed Order",
      eventProfileEmail: "ada@example.com",
      eventValue: 42,
      eventTime: "2025-01-31T10:00:00+00:00",
      uniqueId: "evt-1",
      eventProperties: { item: "hat" },
    }).call;
    assert.equal(create.method, "POST");
    assert.equal(create.path, "/api/events");
    assert.deepEqual(create.body, {
      data: {
        type: "event",
        attributes: {
          properties: { item: "hat" },
          time: "2025-01-31T10:00:00+00:00",
          value: 42,
          unique_id: "evt-1",
          metric: { data: { type: "metric", attributes: { name: "Placed Order" } } },
          profile: { data: { type: "profile", attributes: { email: "ada@example.com" } } },
        },
      },
    });

    const byId = build({
      resource: "event",
      operation: "create",
      metricName: "Viewed",
      eventProfileId: "P1",
    }).call;
    assert.deepEqual(
      ((byId.body as Record<string, unknown>).data as Record<string, unknown>).attributes,
      {
        metric: { data: { type: "metric", attributes: { name: "Viewed" } } },
        profile: { data: { type: "profile", id: "P1" } },
      },
    );

    const get = build({ resource: "event", operation: "get", eventId: "E1" });
    assert.equal(get.call.path, "/api/events/E1");
    assert.equal(build({ resource: "event", operation: "getMany" }).list, true);
  });

  it("builds campaign calls", () => {
    const list = build({ resource: "campaign", operation: "getMany", campaignChannel: "sms" });
    assert.equal(list.list, true);
    assert.deepEqual(list.call.query, { filter: "equals(messages.channel,'sms')" });
    const get = build({ resource: "campaign", operation: "get", campaignId: "C1" });
    assert.equal(get.call.path, "/api/campaigns/C1");
  });

  it("rejects missing or bad values", () => {
    assert.throws(() => build({ resource: "profile", operation: "get" }), /needs "profileId"/);
    assert.throws(
      () => build({ resource: "profile", operation: "get", profileId: "../x" }),
      /not a valid ID/,
    );
    assert.throws(() => build({ resource: "list", operation: "create" }), /needs "listName"/);
    assert.throws(
      () => build({ resource: "list", operation: "addProfiles", listId: "L1" }),
      /needs "profileIds"/,
    );
    assert.throws(
      () => build({ resource: "event", operation: "create", metricName: "X" }),
      /needs "eventProfileEmail" or "eventProfileId"/,
    );
    assert.throws(
      () => build({ resource: "event", operation: "create", eventProfileEmail: "a@b.co" }),
      /needs "metricName"/,
    );
  });
});

describe("klaviyo api", () => {
  it("sends auth, revision, and JSON:API headers", async () => {
    const calls = mockFetch([{ body: { data: [] } }]);
    await callKlaviyo(
      access,
      {
        method: "POST",
        path: "/api/profiles",
        body: { data: { type: "profile", attributes: {} } },
      },
      options,
    );
    assert.equal(calls[0]?.url, "https://a.klaviyo.com/api/profiles");
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, `Klaviyo-API-Key ${API_KEY}`);
    assert.equal(headers.revision, DEFAULT_REVISION);
    assert.equal(headers.accept, "application/vnd.api+json");
    assert.equal(headers["content-type"], "application/vnd.api+json");
  });

  it("returns an empty object for 204", async () => {
    mockFetch([{ status: 204 }]);
    const result = await callKlaviyo(
      access,
      { method: "DELETE", path: "/api/lists/L1/relationships/profiles", body: { data: [] } },
      options,
    );
    assert.deepEqual(result, {});
  });

  it("formats JSON:API errors without leaking the key", async () => {
    mockFetch([
      {
        status: 400,
        body: {
          errors: [
            {
              id: "e1",
              code: "invalid",
              title: "Invalid input.",
              detail: "Email is not valid.",
              source: { pointer: "/data/attributes/email" },
            },
          ],
        },
      },
    ]);
    await assert.rejects(
      callKlaviyo(access, { method: "POST", path: "/api/profiles", body: {} }, options),
      (error: unknown) => {
        assert.ok(error instanceof KlaviyoError);
        assert.equal(error.status, 400);
        assert.match(error.message, /Invalid input/);
        assert.match(error.message, /Email is not valid/);
        assert.match(error.message, /\/data\/attributes\/email/);
        assert.ok(!error.message.includes(API_KEY));
        return true;
      },
    );
  });

  it("reads Retry-After on a rate limit", async () => {
    mockFetch([{ status: 429, headers: { "retry-after": "3" } }]);
    await assert.rejects(
      callKlaviyo(access, { method: "GET", path: "/api/profiles" }, options),
      (error: unknown) => {
        assert.ok(error instanceof KlaviyoError);
        assert.equal(error.status, 429);
        assert.equal(error.retryAfter, 3);
        assert.match(error.message, /Try again in 3 seconds/);
        return true;
      },
    );
  });

  it("follows links.next and respects limit", async () => {
    const calls = mockFetch([
      {
        body: {
          data: [{ id: "1" }, { id: "2" }],
          links: { next: "https://a.klaviyo.com/api/profiles?page[cursor]=abc" },
        },
      },
      { body: { data: [{ id: "3" }], links: {} } },
    ]);
    const items = await callKlaviyoList(
      access,
      { method: "GET", path: "/api/profiles" },
      3,
      options,
    );
    assert.deepEqual(items, [{ id: "1" }, { id: "2" }, { id: "3" }]);
    assert.equal(calls.length, 2);
    assert.match(calls[0]?.url ?? "", /page%5Bsize%5D=3/);
    assert.equal(calls[1]?.url, "https://a.klaviyo.com/api/profiles?page[cursor]=abc");
    const headers = calls[1]?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, `Klaviyo-API-Key ${API_KEY}`);
    assert.equal(headers.revision, DEFAULT_REVISION);
  });

  it("stops at the limit without taking extra items", async () => {
    mockFetch([
      {
        body: {
          data: [{ id: "1" }, { id: "2" }, { id: "3" }],
          links: { next: "https://a.klaviyo.com/api/profiles?page[cursor]=abc" },
        },
      },
    ]);
    const items = await callKlaviyoList(
      access,
      { method: "GET", path: "/api/profiles" },
      2,
      options,
    );
    assert.deepEqual(items, [{ id: "1" }, { id: "2" }]);
  });

  it("rejects a next page outside the API", async () => {
    mockFetch([
      {
        body: {
          data: [{ id: "1" }],
          links: { next: "https://evil.example/api/profiles?page[cursor]=abc" },
        },
      },
    ]);
    await assert.rejects(
      callKlaviyoList(access, { method: "GET", path: "/api/profiles" }, null, options),
      /outside the API/,
    );
  });
});

describe("klaviyo node", () => {
  it("creates a profile", async () => {
    const calls = mockFetch([{ body: { data: { type: "profile", id: "P1" } } }]);
    const result = await run({
      resource: "profile",
      operation: "create",
      email: "ada@example.com",
    });
    assert.deepEqual(result, { port: "out", data: { data: { type: "profile", id: "P1" } } });
    assert.equal(calls[0]?.init.method, "POST");
  });

  it("returns success for a 204 relationship call", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({
      resource: "list",
      operation: "addProfiles",
      listId: "L1",
      profileIds: "P1",
    });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("lists profiles with a limit", async () => {
    mockFetch([{ body: { data: [{ id: "1" }, { id: "2" }], links: {} } }]);
    const result = await run({ resource: "profile", operation: "getMany", limit: 1 });
    assert.deepEqual(result, { port: "out", data: [{ id: "1" }] });
  });

  it("needs a Klaviyo credential", async () => {
    const definition = def("klaviyo.api");
    await assert.rejects(
      Promise.resolve(
        definition.run({
          config: definition.config.parse({ resource: "profile", operation: "getMany" }),
          credential: null,
          signal,
        } as never),
      ),
      /Klaviyo credential/,
    );
  });
});

describe("klaviyo credential", () => {
  it("tests the key with a small list call", async () => {
    const calls = mockFetch([{ body: { data: [] } }]);
    await credentialTypes[0]?.test?.(credential as never);
    assert.equal(calls[0]?.url, "https://a.klaviyo.com/api/lists?page%5Bsize%5D=1");
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, `Klaviyo-API-Key ${API_KEY}`);
    assert.equal(headers.revision, DEFAULT_REVISION);
    assert.equal(credentialTypes[0]?.type, "klaviyo.privateKey");
    assert.deepEqual(credentialTypes[0]?.secretFields, ["apiKey"]);
  });
});
