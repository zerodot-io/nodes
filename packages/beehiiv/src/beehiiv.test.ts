// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { BeehiivError, callBeehiiv, callBeehiivList, urlOf } from "./api";
import { beehiivConfig } from "./config";
import { beehiivCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { unwrap } from "./node";
import { buildRequest, csv } from "./request";
import {
  checkBeehiivEvent,
  clearSeenEvents,
  EVENT_TYPES,
  isDuplicateEvent,
  svixSignature,
  triggerConfig,
  verifyBeehiivRequest,
} from "./trigger";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { apiKey: "secret-key" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: "beehiiv.apiKey", data: { apiKey: "secret-key" } };
const PUB = "pub_0123-abcd";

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
    return new Response(answer.status === 204 ? null : JSON.stringify(answer.body ?? {}), {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const run = async (config: Record<string, unknown>) => {
  const definition = def("beehiiv.api");
  return await definition.run({
    config: definition.config.parse({ publicationId: PUB, ...config }),
    input: null,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

const build = (config: Record<string, unknown>) =>
  buildRequest(beehiivConfig.parse({ publicationId: PUB, ...config }));

afterEach(() => mock.restoreAll());

describe("beehiiv config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(beehiivConfig.safeParse({ resource: "tier", operation: "create" }).success, false);
    assert.equal(beehiivConfig.safeParse({ resource: "tier", operation: "getAll" }).success, true);
  });

  it("has a label and a hint for each option of each select", () => {
    const shape = beehiivConfig.shape as Record<string, { meta(): unknown; def?: unknown }>;
    const options: Record<string, readonly string[]> = {
      resource: [
        "subscription",
        "post",
        "publication",
        "segment",
        "customField",
        "automation",
        "tier",
        "referralProgram",
      ],
      operation: [
        "create",
        "get",
        "getAll",
        "update",
        "delete",
        "addTag",
        "removeTag",
        "getMembers",
        "addSubscriber",
      ],
      identifyBy: ["id", "email"],
      kind: ["string", "integer", "double", "boolean", "date", "datetime", "list"],
      doubleOptOverride: ["not_set", "on", "off"],
    };
    for (const [key, values] of Object.entries(options)) {
      const meta = shape[key]?.meta() as {
        labels?: Record<string, string>;
        hints?: Record<string, string>;
      };
      for (const value of values) {
        assert.ok(meta.labels?.[value], `${key}.${value} label`);
        assert.ok(meta.hints?.[value], `${key}.${value} hint`);
      }
    }
  });

  it("has a label and a hint for each trigger event", () => {
    const meta = (triggerConfig.shape.events.meta() ?? {}) as {
      labels?: Record<string, string>;
      hints?: Record<string, string>;
    };
    for (const event of EVENT_TYPES) {
      assert.ok(meta.labels?.[event], `${event} label`);
      assert.ok(meta.hints?.[event], `${event} hint`);
    }
  });
});

describe("beehiiv request: subscription", () => {
  it("creates with the additional fields and drops empty values", () => {
    const { call } = build({
      operation: "create",
      email: " ada@example.com ",
      additionalFields: {
        reactivateExisting: true,
        sendWelcomeEmail: false,
        utmSource: "zerodot",
        tier: "premium",
        premiumTiers: "Gold, Silver",
        automationIds: "",
        newsletterListIds: "lst_1",
        customFields: { "First Name": "Ada", Age: 36 },
      },
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, `/publications/${PUB}/subscriptions`);
    assert.deepEqual(call.body, {
      email: "ada@example.com",
      reactivate_existing: true,
      send_welcome_email: false,
      utm_source: "zerodot",
      tier: "premium",
      premium_tiers: ["Gold", "Silver"],
      newsletter_list_ids: ["lst_1"],
      custom_fields: [
        { name: "First Name", value: "Ada" },
        { name: "Age", value: 36 },
      ],
    });
  });

  it("needs an email and a publication ID", () => {
    assert.throws(() => build({ operation: "create" }), /"email"/);
    assert.throws(
      () => buildRequest(beehiivConfig.parse({ operation: "create", email: "a@b.c" })),
      /publicationId/,
    );
  });

  it("gets by email with the email in the path, and by ID", () => {
    const byEmail = build({
      operation: "get",
      email: "a+b@example.com",
      expandSubscription: ["tags"],
    });
    assert.equal(
      byEmail.call.path,
      `/publications/${PUB}/subscriptions/by_email/a%2Bb%40example.com`,
    );
    assert.deepEqual(byEmail.call.query, { "expand[]": ["tags"] });
    const byId = build({ operation: "get", identifyBy: "id", subscriptionId: "sub_123" });
    assert.equal(byId.call.path, `/publications/${PUB}/subscriptions/sub_123`);
    assert.throws(() => build({ operation: "get", identifyBy: "id" }), /subscriptionId/);
  });

  it("checks that an ID is safe for a path", () => {
    assert.throws(
      () => build({ operation: "delete", subscriptionId: "../publications" }),
      /not an ID/,
    );
    assert.throws(() => build({ publicationId: "pub_1/../x", operation: "delete" }), /not an ID/);
  });

  it("lists with filters", () => {
    const { call, list } = build({
      operation: "getAll",
      expandSubscription: ["stats", "custom_fields"],
      filters: {
        status: "active",
        tier: "premium",
        premiumTiers: "Gold",
        creationDate: "2026/01/31",
      },
    });
    assert.equal(list, true);
    assert.equal(call.path, `/publications/${PUB}/subscriptions`);
    assert.deepEqual(call.query, {
      "expand[]": ["stats", "custom_fields"],
      status: "active",
      tier: "premium",
      "premium_tiers[]": ["Gold"],
      "premium_tier_ids[]": [],
      email: undefined,
      creation_date: "2026/01/31",
      direction: undefined,
    });
  });

  it("updates by email or by ID with a PUT", () => {
    const { call } = build({
      operation: "update",
      email: "a@b.c",
      updateFields: { newEmail: "n@b.c", unsubscribe: true, unsubscribeNewsletterListIds: "l1,l2" },
    });
    assert.equal(call.method, "PUT");
    assert.equal(call.path, `/publications/${PUB}/subscriptions/by_email/a%40b.c`);
    assert.deepEqual(call.body, {
      email: "n@b.c",
      unsubscribe: true,
      unsubscribe_newsletter_list_ids: ["l1", "l2"],
    });
    const byId = build({ operation: "update", identifyBy: "id", subscriptionId: "sub_9" });
    assert.equal(byId.call.path, `/publications/${PUB}/subscriptions/sub_9`);
  });

  it("deletes by ID", () => {
    const { call } = build({ operation: "delete", subscriptionId: "sub_9" });
    assert.equal(call.method, "DELETE");
    assert.equal(call.path, `/publications/${PUB}/subscriptions/sub_9`);
  });

  it("adds and removes tags", () => {
    const add = build({ operation: "addTag", subscriptionId: "sub_9", tags: "vip, beta" });
    assert.equal(add.call.method, "POST");
    assert.equal(add.call.path, `/publications/${PUB}/subscriptions/sub_9/tags`);
    assert.deepEqual(add.call.body, { tags: ["vip", "beta"] });
    const remove = build({ operation: "removeTag", subscriptionId: "sub_9", tags: "vip" });
    assert.equal(remove.call.method, "DELETE");
    assert.deepEqual(remove.call.body, { tags: ["vip"] });
    assert.throws(() => build({ operation: "addTag", subscriptionId: "sub_9" }), /"tags"/);
  });
});

describe("beehiiv request: other resources", () => {
  it("creates a post from HTML", () => {
    const { call } = build({
      resource: "post",
      operation: "create",
      title: "Hello",
      bodyContent: "<p>Hi</p>",
      postFields: { status: "draft", contentTags: "news, tips", emailCaptureType: "gated" },
    });
    assert.equal(call.path, `/publications/${PUB}/posts`);
    assert.deepEqual(call.body, {
      title: "Hello",
      body_content: "<p>Hi</p>",
      status: "draft",
      content_tags: ["news", "tips"],
      email_capture_type_override: "gated",
    });
    assert.throws(
      () => build({ resource: "post", operation: "create", title: "x" }),
      /bodyContent/,
    );
  });

  it("gets, lists, and deletes posts", () => {
    const get = build({
      resource: "post",
      operation: "get",
      postId: "post_1",
      expandPost: ["stats"],
    });
    assert.equal(get.call.path, `/publications/${PUB}/posts/post_1`);
    assert.deepEqual(get.call.query, { expand: ["stats"] });
    const list = build({
      resource: "post",
      operation: "getAll",
      postFilters: {
        status: "confirmed",
        slugs: "a,b",
        orderBy: "publish_date",
        direction: "desc",
      },
    });
    assert.equal(list.list, true);
    assert.deepEqual(list.call.query?.["slugs[]"], ["a", "b"]);
    assert.equal(list.call.query?.order_by, "publish_date");
    const del = build({ resource: "post", operation: "delete", postId: "post_1" });
    assert.equal(del.call.method, "DELETE");
  });

  it("gets publications without the publication ID for the list", () => {
    const list = buildRequest(
      beehiivConfig.parse({ resource: "publication", operation: "getAll" }),
    );
    assert.equal(list.call.path, "/publications");
    assert.equal(list.list, true);
    const one = build({ resource: "publication", operation: "get", expandPublication: ["stats"] });
    assert.equal(one.call.path, `/publications/${PUB}`);
    assert.deepEqual(one.call.query, { expand: ["stats"] });
  });

  it("handles segments", () => {
    const get = build({
      resource: "segment",
      operation: "get",
      segmentId: "seg_1",
      includeStats: true,
    });
    assert.equal(get.call.path, `/publications/${PUB}/segments/seg_1`);
    assert.deepEqual(get.call.query, { "expand[]": ["stats"] });
    const all = build({
      resource: "segment",
      operation: "getAll",
      segmentFilters: { type: "all", status: "completed" },
    });
    assert.equal(all.call.query?.type, undefined);
    assert.equal(all.call.query?.status, "completed");
    const members = build({ resource: "segment", operation: "getMembers", segmentId: "seg_1" });
    assert.equal(members.call.path, `/publications/${PUB}/segments/seg_1/members`);
    assert.equal(members.list, true);
    const del = build({ resource: "segment", operation: "delete", segmentId: "seg_1" });
    assert.equal(del.call.method, "DELETE");
  });

  it("handles custom fields", () => {
    const create = build({
      resource: "customField",
      operation: "create",
      kind: "integer",
      display: " Age ",
    });
    assert.equal(create.call.path, `/publications/${PUB}/custom_fields`);
    assert.deepEqual(create.call.body, { kind: "integer", display: "Age" });
    const update = build({
      resource: "customField",
      operation: "update",
      customFieldId: "cf_1",
      display: "Years",
    });
    assert.equal(update.call.method, "PUT");
    assert.equal(update.call.path, `/publications/${PUB}/custom_fields/cf_1`);
    assert.throws(() => build({ resource: "customField", operation: "create" }), /display/);
    assert.equal(
      build({ resource: "customField", operation: "delete", customFieldId: "cf_1" }).call.method,
      "DELETE",
    );
    assert.equal(build({ resource: "customField", operation: "getAll" }).list, true);
  });

  it("adds a subscriber to an automation by email or ID", () => {
    const { call } = build({
      resource: "automation",
      operation: "addSubscriber",
      automationId: "aut_1",
      email: "a@b.c",
      doubleOptOverride: "off",
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, `/publications/${PUB}/automations/aut_1/journeys`);
    assert.deepEqual(call.body, {
      email: "a@b.c",
      double_opt_override: "off",
    });
    const byId = build({
      resource: "automation",
      operation: "addSubscriber",
      automationId: "aut_1",
      subscriptionId: "sub_1",
    });
    assert.equal(byId.call.body?.subscription_id, "sub_1");
    assert.throws(
      () => build({ resource: "automation", operation: "addSubscriber", automationId: "aut_1" }),
      /"email" or "subscriptionId"/,
    );
  });

  it("lists automations, tiers, and the referral program", () => {
    const automations = build({ resource: "automation", operation: "getAll", includeStats: true });
    assert.deepEqual(automations.call.query, { "expand[]": ["stats"] });
    const tiers = build({ resource: "tier", operation: "getAll", expandTier: ["prices"] });
    assert.equal(tiers.call.path, `/publications/${PUB}/tiers`);
    assert.deepEqual(tiers.call.query, { "expand[]": ["prices"] });
    const referral = build({ resource: "referralProgram", operation: "get" });
    assert.equal(referral.call.path, `/publications/${PUB}/referral_program`);
    assert.equal(referral.list, true);
  });

  it("splits a comma list", () => {
    assert.deepEqual(csv(" a, ,b ,"), ["a", "b"]);
    assert.deepEqual(csv(undefined), []);
  });
});

describe("beehiiv api", () => {
  it("repeats array keys and drops empty values in the address", () => {
    const url = urlOf({
      method: "GET",
      path: "/publications",
      query: { "expand[]": ["a", "b"], limit: 5, empty: "", none: undefined, flag: false },
    });
    assert.equal(
      url.href,
      "https://api.beehiiv.com/v2/publications?expand%5B%5D=a&expand%5B%5D=b&limit=5&flag=false",
    );
  });

  it("sends a Bearer key and a JSON body", async () => {
    const calls = mockFetch([{ body: { data: { id: "sub_1" } } }]);
    await callBeehiiv(
      access,
      { method: "POST", path: "/publications/p1/subscriptions", body: { email: "a@b.c" } },
      options,
    );
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, "Bearer secret-key");
    assert.equal(headers["content-type"], "application/json");
    assert.equal(calls[0]?.init.body, '{"email":"a@b.c"}');
    assert.equal(calls[0]?.init.method, "POST");
  });

  it("gives an error with the details, a hint, and no key", async () => {
    mockFetch([
      {
        status: 400,
        body: {
          status: 400,
          statusText: "Bad Request",
          errors: [{ message: "Email is invalid", code: "INVALID_EMAIL" }],
        },
      },
    ]);
    await assert.rejects(
      callBeehiiv(access, { method: "GET", path: "/publications/p1/subscriptions" }, options),
      (error: unknown) => {
        assert.ok(error instanceof BeehiivError);
        assert.equal(error.status, 400);
        assert.equal(error.code, "INVALID_EMAIL");
        assert.match(error.message, /Email is invalid/);
        assert.match(error.message, /Error code INVALID_EMAIL/);
        assert.doesNotMatch(error.message, /secret-key/);
        return true;
      },
    );
    mockFetch([{ status: 401, body: { status: 401, statusText: "Unauthorized" } }]);
    await assert.rejects(
      callBeehiiv(access, { method: "GET", path: "/publications" }, options),
      /did not accept the API key/,
    );
  });

  it("reports a rate limit with the wait", async () => {
    mockFetch([{ status: 429, headers: { "retry-after": "12" } }]);
    await assert.rejects(
      callBeehiiv(access, { method: "GET", path: "/publications" }, options),
      (error: unknown) => {
        assert.ok(error instanceof BeehiivError);
        assert.equal(error.status, 429);
        assert.equal(error.retryAfter, 12);
        assert.match(error.message, /Try again in 12 seconds/);
        return true;
      },
    );
  });

  it("waits for a 202 answer and tries again", async () => {
    const calls = mockFetch([
      { status: 202, headers: { "retry-after": "0" } },
      { body: { data: { id: "post_1" } } },
    ]);
    const answer = await callBeehiiv(
      access,
      { method: "GET", path: "/publications/p1/posts/post_1" },
      options,
    );
    assert.equal(calls.length, 2);
    assert.deepEqual(answer, { data: { id: "post_1" } });
  });

  it("stops after some 202 answers", async () => {
    const pending: Answer = { status: 202, headers: { "retry-after": "0" } };
    const calls = mockFetch([pending, pending, pending, pending, pending]);
    await assert.rejects(
      callBeehiiv(access, { method: "GET", path: "/publications/p1/posts/post_1" }, options),
      /not ready \(202\)/,
    );
    assert.equal(calls.length, 4);
  });

  it("follows the cursor until the limit", async () => {
    const calls = mockFetch([
      { body: { data: [{ id: 1 }, { id: 2 }], has_more: true, next_cursor: "c1" } },
      { body: { data: [{ id: 3 }, { id: 4 }], has_more: true, next_cursor: "c2" } },
      { body: { data: [{ id: 5 }], has_more: false, next_cursor: null } },
    ]);
    const items = await callBeehiivList(
      access,
      { method: "GET", path: "/publications/p1/subscriptions", query: { status: "active" } },
      3,
      options,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }, { id: 3 }]);
    assert.equal(calls.length, 2);
    const first = new URL(calls[0]?.url ?? "");
    assert.equal(first.searchParams.get("limit"), "3");
    assert.equal(first.searchParams.get("cursor"), null);
    assert.equal(first.searchParams.get("status"), "active");
    assert.equal(new URL(calls[1]?.url ?? "").searchParams.get("cursor"), "c1");
  });

  it("returns all items by the cursor", async () => {
    const calls = mockFetch([
      { body: { data: [{ id: 1 }], has_more: true, next_cursor: "c1" } },
      { body: { data: [{ id: 2 }], has_more: false } },
    ]);
    const items = await callBeehiivList(
      access,
      { method: "GET", path: "/publications/p1/subscriptions" },
      null,
      options,
    );
    assert.equal(items.length, 2);
    assert.equal(new URL(calls[0]?.url ?? "").searchParams.get("limit"), "100");
  });

  it("follows the pages when the answer has no cursor", async () => {
    const calls = mockFetch([
      { body: { data: [{ id: 1 }], page: 1, total_pages: 2, limit: 1 } },
      { body: { data: [{ id: 2 }], page: 2, total_pages: 2, limit: 1 } },
    ]);
    const items = await callBeehiivList(
      access,
      { method: "GET", path: "/publications/p1/posts" },
      null,
      options,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }]);
    assert.equal(calls.length, 2);
    assert.equal(new URL(calls[0]?.url ?? "").searchParams.get("page"), null);
    assert.equal(new URL(calls[1]?.url ?? "").searchParams.get("page"), "2");
  });

  it("stops at an empty page", async () => {
    const calls = mockFetch([{ body: { data: [], page: 1, total_pages: 5 } }]);
    const items = await callBeehiivList(
      access,
      { method: "GET", path: "/publications" },
      null,
      options,
    );
    assert.deepEqual(items, []);
    assert.equal(calls.length, 1);
  });
});

describe("beehiiv node", () => {
  it("creates a subscription and gives the object", async () => {
    const calls = mockFetch([{ body: { data: { id: "sub_1", email: "a@b.c" } } }]);
    const result = await run({ operation: "create", email: "a@b.c" });
    assert.deepEqual(result, { port: "out", data: { id: "sub_1", email: "a@b.c" } });
    assert.equal(calls[0]?.url, `https://api.beehiiv.com/v2/publications/${PUB}/subscriptions`);
  });

  it("keeps the warnings with the object", () => {
    assert.deepEqual(unwrap({ data: { id: "s" }, warnings: [{ message: "m", code: "c" }] }), {
      id: "s",
      warnings: [{ message: "m", code: "c" }],
    });
    assert.deepEqual(unwrap({ data: { id: "s" }, warnings: [] }), { id: "s" });
  });

  it("says success for a delete", async () => {
    mockFetch([{ status: 204 }]);
    assert.deepEqual(await run({ operation: "delete", subscriptionId: "sub_1" }), {
      port: "out",
      data: { success: true },
    });
  });

  it("lists with a limit", async () => {
    mockFetch([{ body: { data: [{ id: 1 }, { id: 2 }, { id: 3 }], has_more: false } }]);
    const result = await run({ operation: "getAll", limit: 2 });
    assert.deepEqual(result, { port: "out", data: [{ id: 1 }, { id: 2 }] });
  });

  it("needs a beehiiv credential", async () => {
    const definition = def("beehiiv.api");
    await assert.rejects(
      async () =>
        await definition.run({
          config: definition.config.parse({ publicationId: PUB, email: "a@b.c" }),
          input: null,
          credential: { type: "other", data: {} },
          signal,
          scope: {},
          tables: null,
          sandbox: null,
        } as never),
      /needs a beehiiv credential/,
    );
  });

  it("exports the node, the trigger, and the credential", () => {
    assert.deepEqual(nodes.map((node) => node.type).sort(), ["beehiiv.api", "trigger.beehiiv"]);
    assert.deepEqual(
      credentialTypes.map((type) => type.type),
      ["beehiiv.apiKey"],
    );
  });
});

describe("beehiiv credential", () => {
  it("tests the key against the publications", async () => {
    const calls = mockFetch([{ body: { data: [] } }]);
    await beehiivCredential.test?.({ type: "beehiiv.apiKey", data: { apiKey: "k" } } as never);
    assert.equal(calls[0]?.url, "https://api.beehiiv.com/v2/publications?limit=1");
    const headers = (calls[0]?.init.headers ?? {}) as Record<string, string>;
    assert.equal(headers.authorization, "Bearer k");
  });

  it("fails with a bad key", async () => {
    mockFetch([{ status: 401, body: { errors: [{ message: "Unauthorized", code: "X" }] } }]);
    await assert.rejects(
      beehiivCredential.test?.({ type: "beehiiv.apiKey", data: { apiKey: "bad" } } as never) ??
        Promise.resolve(),
      /failed \(401\)/,
    );
  });

  it("marks the key and the signing secret as secret", () => {
    assert.deepEqual(beehiivCredential.secretFields, ["apiKey", "webhookSecret"]);
  });
});

describe("beehiiv trigger", () => {
  // Built at run time, so secret scanners do not flag a fake secret.
  const SECRET = `whsec_${Buffer.from("beehiiv-test-secret-bytes").toString("base64")}`;
  const NOW = 1_700_000_000_000;
  const stamp = String(NOW / 1000);
  const body = JSON.stringify({
    uid: "evt_1",
    event_type: "subscription.created",
    event_timestamp: 1_700_000_000,
    data: { id: "sub_1", email: "a@b.c" },
  });

  const signed = (secret: string, id: string, timestamp: string, payload: string) => ({
    "svix-id": id,
    "svix-timestamp": timestamp,
    "svix-signature": `v1,${svixSignature(secret, id, timestamp, payload)}`,
  });

  beforeEach(() => clearSeenEvents());

  it("matches an independent HMAC-SHA256 calculation", () => {
    const key = Buffer.from("beehiiv-test-secret-bytes");
    const expected = createHmac("sha256", key).update(`msg_1.${stamp}.${body}`).digest("base64");
    assert.equal(svixSignature(SECRET, "msg_1", stamp, body), expected);
  });

  it("checks the signature", () => {
    const headers = signed(SECRET, "msg_1", stamp, body);
    assert.equal(verifyBeehiivRequest(SECRET, { headers, rawBody: body }, NOW), true);
    // Another body, another secret, and a missing body all fail.
    assert.equal(verifyBeehiivRequest(SECRET, { headers, rawBody: `${body} ` }, NOW), false);
    assert.equal(
      verifyBeehiivRequest(
        `whsec_${Buffer.from("other").toString("base64")}`,
        { headers, rawBody: body },
        NOW,
      ),
      false,
    );
    assert.equal(verifyBeehiivRequest(SECRET, { headers }, NOW), false);
  });

  it("accepts one good signature in a list, and any header case", () => {
    const good = svixSignature(SECRET, "msg_1", stamp, body);
    const headers = {
      "Svix-Id": "msg_1",
      "Svix-Timestamp": stamp,
      "Svix-Signature": `v1,AAAA v1,${good} v2,${good}`,
    };
    assert.equal(verifyBeehiivRequest(SECRET, { headers, rawBody: body }, NOW), true);
    const onlyOtherVersion = { ...headers, "Svix-Signature": `v2,${good}` };
    assert.equal(
      verifyBeehiivRequest(SECRET, { headers: onlyOtherVersion, rawBody: body }, NOW),
      false,
    );
  });

  it("rejects an old or a bad timestamp, and a missing header", () => {
    const old = String(NOW / 1000 - 301);
    assert.equal(
      verifyBeehiivRequest(SECRET, { headers: signed(SECRET, "m", old, body), rawBody: body }, NOW),
      false,
    );
    assert.equal(
      verifyBeehiivRequest(
        SECRET,
        { headers: signed(SECRET, "m", String(NOW / 1000 - 299), body), rawBody: body },
        NOW,
      ),
      true,
    );
    assert.equal(
      verifyBeehiivRequest(
        SECRET,
        { headers: signed(SECRET, "m", "abc", body), rawBody: body },
        NOW,
      ),
      false,
    );
    assert.equal(verifyBeehiivRequest(SECRET, { headers: {}, rawBody: body }, NOW), false);
  });

  it("accepts the events that the config lists", () => {
    const config = triggerConfig.parse({ events: ["subscription.created"] });
    const verdict = checkBeehiivEvent(config, body);
    assert.deepEqual(verdict, {
      verdict: "accept",
      input: {
        uid: "evt_1",
        type: "subscription.created",
        timestamp: 1_700_000_000,
        data: { id: "sub_1", email: "a@b.c" },
      },
    });
    const other = JSON.stringify({ uid: "e2", event_type: "post.sent", data: {} });
    assert.deepEqual(checkBeehiivEvent(config, other), { verdict: "ignore" });
    const all = triggerConfig.parse({ events: ["*"] });
    assert.equal(checkBeehiivEvent(all, other).verdict, "accept");
    assert.deepEqual(checkBeehiivEvent(all, "not json"), { verdict: "ignore" });
    assert.deepEqual(checkBeehiivEvent(all, "{}"), { verdict: "ignore" });
  });

  it("remembers a message ID for a while", () => {
    assert.equal(isDuplicateEvent("m1", NOW), false);
    assert.equal(isDuplicateEvent("m1", NOW + 1000), true);
    assert.equal(isDuplicateEvent("m1", NOW + 601_000), false);
  });

  const receive = async (
    headers: Record<string, string>,
    rawBody: string,
    data: Record<string, unknown> = { apiKey: "k", webhookSecret: SECRET },
    config: Record<string, unknown> = { events: ["subscription.created"] },
  ) => {
    const trigger = def("trigger.beehiiv");
    return await trigger.webhook?.receive({
      config,
      credential: { type: "beehiiv.apiKey", data },
      request: { method: "POST", headers, query: {}, body: JSON.parse(rawBody), rawBody },
      url: "https://zerodot.test/hooks/abc",
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
      state: null,
      signal,
    } as never);
  };

  it("rejects a bad signature, a missing secret, and a replay", async () => {
    const now = String(Math.floor(Date.now() / 1000));
    const good = signed(SECRET, "msg_9", now, body);
    assert.equal(
      (await receive({ ...good, "svix-signature": "v1,AAAA" }, body))?.verdict,
      "forbidden",
    );
    assert.equal((await receive(good, body, { apiKey: "k" }))?.verdict, "forbidden");
    assert.equal((await receive(good, body, {}))?.verdict, "forbidden");
    assert.equal((await receive(good, body))?.verdict, "accept");
    assert.equal((await receive(good, body))?.verdict, "ignore");
    assert.equal(def("trigger.beehiiv").webhookTest, undefined);
  });

  it("makes the webhook at activate, and removes it at deactivate", async () => {
    const trigger = def("trigger.beehiiv");
    const calls = mockFetch([
      {
        body: {
          data: [
            { id: "wh_old", url: "https://zerodot.test/hooks/abc" },
            { id: "wh_x", url: "https://other.test" },
          ],
        },
      },
      { status: 204 },
      { body: { data: { id: "wh_new", url: "https://zerodot.test/hooks/abc" } } },
      { status: 204 },
    ]);
    const context = {
      config: { publicationId: PUB, events: ["subscription.created", "post.sent"] },
      credential,
      url: "https://zerodot.test/hooks/abc",
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
      state: null,
      signal,
    };
    const state = await trigger.webhook?.activate?.(context as never);
    assert.deepEqual(state, { publicationId: PUB, webhookId: "wh_new" });
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(calls[1]?.init.method, "DELETE");
    assert.ok(calls[1]?.url.endsWith(`/publications/${PUB}/webhooks/wh_old`));
    assert.equal(calls[2]?.init.method, "POST");
    assert.deepEqual(JSON.parse(String(calls[2]?.init.body)), {
      url: "https://zerodot.test/hooks/abc",
      event_types: ["subscription.created", "post.sent"],
      description: "zerodot",
    });
    await trigger.webhook?.deactivate?.({ ...context, state } as never);
    assert.equal(calls[3]?.init.method, "DELETE");
    assert.ok(calls[3]?.url.endsWith(`/publications/${PUB}/webhooks/wh_new`));
  });

  it("sends all event types for All Events, and a webhook made by hand is left alone", async () => {
    const trigger = def("trigger.beehiiv");
    const calls = mockFetch([{ body: { data: [] } }, { body: { data: { id: "wh_1" } } }]);
    const context = {
      config: { publicationId: PUB, events: ["*"] },
      credential,
      url: "https://zerodot.test/hooks/abc",
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
      state: null,
      signal,
    };
    await trigger.webhook?.activate?.(context as never);
    const sent = JSON.parse(String(calls[1]?.init.body)) as { event_types: string[] };
    assert.equal(sent.event_types.length, EVENT_TYPES.length - 1);
    assert.ok(!sent.event_types.includes("*"));
    calls.length = 0;
    const manual = { ...context, config: { ...context.config, registerWebhook: false } };
    assert.equal(await trigger.webhook?.activate?.(manual as never), null);
    assert.equal(calls.length, 0);
  });
});
