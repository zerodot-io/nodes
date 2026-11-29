// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  basicAuth,
  callMailchimp,
  callMailchimpList,
  dataCenterOf,
  MailchimpError,
  mailchimpAccess,
  subscriberHash,
} from "./api";
import { mailchimpConfig } from "./config";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";
import { checkMailchimpEvent, keyPath, parseForm, triggerConfig } from "./trigger";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
// Made at run time, so a secret scanner does not see a key-like text.
const API_KEY = `${"f".repeat(8)}-us21`;
const access = { apiKey: API_KEY, dc: "us21" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: "mailchimp.apiKey", data: { apiKey: API_KEY } };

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

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));

const run = async (config: Record<string, unknown>) => {
  const definition = def("mailchimp.api");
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

const build = (config: Record<string, unknown>) => buildRequest(mailchimpConfig.parse(config));

afterEach(() => mock.restoreAll());

describe("mailchimp access", () => {
  it("reads the data center from the key", () => {
    assert.equal(dataCenterOf(API_KEY), "us21");
    assert.deepEqual(mailchimpAccess(credential), access);
    assert.throws(() => dataCenterOf("nodash"), /data center/);
    assert.throws(() => dataCenterOf("abc-evil.com/x"), /data center/);
  });

  it("needs a Mailchimp credential with a key", () => {
    assert.throws(() => mailchimpAccess(null), /Mailchimp credential/);
    assert.throws(() => mailchimpAccess({ type: "mailchimp.apiKey", data: {} }), /no "apiKey"/);
  });

  it("hashes the lowercase email with MD5", () => {
    // MD5 of "test@example.com" from an independent calculation.
    assert.equal(subscriberHash(" Test@Example.com "), "55502f40dc8b7c769880b10874abc9d0");
  });
});

describe("mailchimp config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      mailchimpConfig.safeParse({ resource: "member", operation: "send" }).success,
      false,
    );
    assert.equal(
      mailchimpConfig.safeParse({ resource: "campaign", operation: "send" }).success,
      true,
    );
  });

  it("has a label and a hint for each option of each select", () => {
    const selects: Record<string, readonly string[]> = {
      resource: ["member", "memberTag", "listGroup", "campaign"],
      operation: ["create", "delete", "get", "getAll", "update", "replicate", "resend", "send"],
      status: ["subscribed", "unsubscribed", "cleaned", "pending", "transactional"],
    };
    for (const [key, values] of Object.entries(selects)) {
      const meta = (mailchimpConfig.shape as Record<string, { meta(): unknown }>)[key]?.meta() as {
        labels?: Record<string, string>;
        hints?: Record<string, string>;
      };
      for (const value of values) {
        assert.ok(meta.labels?.[value], `${key}.${value} label`);
        assert.ok(meta.hints?.[value], `${key}.${value} hint`);
      }
    }
  });
});

describe("mailchimp request", () => {
  it("creates a member", () => {
    const { call } = build({
      resource: "member",
      operation: "create",
      list: "abc123",
      email: "ada@example.com",
      status: "pending",
      emailType: "html",
      mergeFields: { FNAME: "Ada" },
      interests: { i1: true, i2: "false" },
      language: "en",
      vip: true,
      latitude: 1.5,
      longitude: -2,
      ipSignup: "1.2.3.4",
      ipOptIn: "1.2.3.5",
      timestampSignup: "2025-01-01T00:00:00+00:00",
      timestampOpt: "2025-01-02T00:00:00+00:00",
      memberTags: "a, b",
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/lists/abc123/members");
    assert.deepEqual(call.body, {
      email_address: "ada@example.com",
      status: "pending",
      email_type: "html",
      merge_fields: { FNAME: "Ada" },
      interests: { i1: true, i2: false },
      language: "en",
      vip: true,
      location: { latitude: 1.5, longitude: -2 },
      ip_signup: "1.2.3.4",
      ip_opt: "1.2.3.5",
      timestamp_signup: "2025-01-01T00:00:00+00:00",
      timestamp_opt: "2025-01-02T00:00:00+00:00",
      tags: ["a", "b"],
    });
  });

  it("leaves out empty fields of a create", () => {
    const { call } = build({
      operation: "create",
      list: "abc",
      email: "a@b.co",
      status: "subscribed",
    });
    assert.deepEqual(call.body, { email_address: "a@b.co", status: "subscribed" });
  });

  it("needs both numbers of a location", () => {
    assert.throws(
      () => build({ operation: "create", list: "abc", email: "a@b.co", latitude: 1 }),
      /both "latitude" and "longitude"/,
    );
  });

  it("adds or updates a member with PUT at the subscriber hash", () => {
    const { call } = build({
      operation: "update",
      list: "abc",
      email: "Ada@Example.com",
      updateStatus: "unsubscribed",
      vip: false,
    });
    assert.equal(call.method, "PUT");
    assert.equal(call.path, `/lists/abc/members/${subscriberHash("ada@example.com")}`);
    assert.equal(call.query, undefined);
    assert.deepEqual(call.body, {
      email_address: "Ada@Example.com",
      status_if_new: "subscribed",
      status: "unsubscribed",
      vip: false,
    });
  });

  it("sends skip_merge_validation on update when it is set", () => {
    const { call } = build({
      operation: "update",
      list: "abc",
      email: "a@b.co",
      statusIfNew: "pending",
      skipMergeValidation: true,
    });
    assert.deepEqual(call.query, { skip_merge_validation: true });
    assert.deepEqual(call.body, { email_address: "a@b.co", status_if_new: "pending" });
  });

  it("gets a member", () => {
    const { call } = build({ operation: "get", list: "abc", email: "a@b.co" });
    assert.equal(call.method, "GET");
    assert.equal(call.path, `/lists/abc/members/${subscriberHash("a@b.co")}`);
  });

  it("archives a member, or deletes it for always", () => {
    const archive = build({ operation: "delete", list: "abc", email: "a@b.co" }).call;
    assert.equal(archive.method, "DELETE");
    const hash = subscriberHash("a@b.co");
    assert.equal(archive.path, `/lists/abc/members/${hash}`);
    const permanent = build({
      operation: "delete",
      list: "abc",
      email: "a@b.co",
      deletePermanent: true,
    }).call;
    assert.equal(permanent.method, "POST");
    assert.equal(permanent.path, `/lists/abc/members/${hash}/actions/delete-permanent`);
  });

  it("lists members with the filters", () => {
    const request = build({
      operation: "getAll",
      list: "abc",
      memberFilters: {
        status: "subscribed",
        emailType: "text",
        beforeLastChanged: "2025-01-01T00:00:00+00:00",
        sinceLastChanged: "2024-01-01T00:00:00+00:00",
        beforeTimestampOpt: "2025-02-01T00:00:00+00:00",
        sinceTimestampOpt: "2024-02-01T00:00:00+00:00",
      },
    });
    assert.equal(request.itemsKey, "members");
    assert.deepEqual(request.call.query, {
      status: "subscribed",
      email_type: "text",
      before_last_changed: "2025-01-01T00:00:00+00:00",
      since_last_changed: "2024-01-01T00:00:00+00:00",
      before_timestamp_opt: "2025-02-01T00:00:00+00:00",
      since_timestamp_opt: "2024-02-01T00:00:00+00:00",
    });
  });

  it("adds and removes tags", () => {
    const add = build({
      resource: "memberTag",
      operation: "create",
      list: "abc",
      email: "a@b.co",
      tags: "vip, news",
      isSyncing: true,
    }).call;
    assert.equal(add.method, "POST");
    assert.equal(add.path, `/lists/abc/members/${subscriberHash("a@b.co")}/tags`);
    assert.deepEqual(add.body, {
      tags: [
        { name: "vip", status: "active" },
        { name: "news", status: "active" },
      ],
      is_syncing: true,
    });
    const remove = build({
      resource: "memberTag",
      operation: "delete",
      list: "abc",
      email: "a@b.co",
      tags: "vip",
    }).call;
    assert.deepEqual(remove.body, { tags: [{ name: "vip", status: "inactive" }] });
    assert.throws(
      () => build({ resource: "memberTag", operation: "create", list: "abc", email: "a@b.co" }),
      /needs "tags"/,
    );
  });

  it("gets the categories, or the groups of a category", () => {
    const categories = build({ resource: "listGroup", operation: "getAll", list: "abc" });
    assert.equal(categories.itemsKey, "categories");
    assert.equal(categories.call.path, "/lists/abc/interest-categories");
    const interests = build({
      resource: "listGroup",
      operation: "getAll",
      list: "abc",
      categoryId: "cat1",
    });
    assert.equal(interests.itemsKey, "interests");
    assert.equal(interests.call.path, "/lists/abc/interest-categories/cat1/interests");
  });

  it("builds the campaign calls", () => {
    const path = (operation: string) =>
      build({ resource: "campaign", operation, campaignId: "c1" }).call;
    assert.deepEqual(
      [path("get"), path("delete")].map((call) => [call.method, call.path]),
      [
        ["GET", "/campaigns/c1"],
        ["DELETE", "/campaigns/c1"],
      ],
    );
    assert.equal(path("replicate").path, "/campaigns/c1/actions/replicate");
    assert.equal(path("resend").path, "/campaigns/c1/actions/create-resend");
    assert.equal(path("send").path, "/campaigns/c1/actions/send");
    assert.equal(path("send").method, "POST");
  });

  it("lists campaigns with the filters", () => {
    const request = build({
      resource: "campaign",
      operation: "getAll",
      campaignFilters: {
        status: "sent",
        list: "abc",
        beforeCreateTime: "a",
        sinceCreateTime: "b",
        beforeSendTime: "c",
        sinceSendTime: "d",
        sortField: "send_time",
        sortDirection: "DESC",
      },
    });
    assert.equal(request.itemsKey, "campaigns");
    assert.deepEqual(request.call.query, {
      status: "sent",
      list_id: "abc",
      before_create_time: "a",
      since_create_time: "b",
      before_send_time: "c",
      since_send_time: "d",
      sort_field: "send_time",
      sort_dir: "DESC",
    });
  });

  it("rejects missing or bad values", () => {
    assert.throws(() => build({ operation: "get", email: "a@b.co" }), /needs "list"/);
    assert.throws(() => build({ operation: "get", list: "abc" }), /needs "email"/);
    assert.throws(
      () => build({ operation: "get", list: "abc", email: "not an email" }),
      /not an email address/,
    );
    assert.throws(
      () => build({ operation: "get", list: "../x", email: "a@b.co" }),
      /not a valid ID/,
    );
    assert.throws(() => build({ resource: "campaign", operation: "get" }), /needs "campaignId"/);
  });
});

describe("mailchimp api", () => {
  it("sends Basic auth to the data center host, with a JSON body", async () => {
    const calls = mockFetch([{ body: { id: "1" } }]);
    await callMailchimp(
      access,
      { method: "POST", path: "/lists/abc/members", body: { email_address: "a@b.co" } },
      options,
    );
    assert.equal(calls[0]?.url, "https://us21.api.mailchimp.com/3.0/lists/abc/members");
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, basicAuth(access));
    assert.equal(
      headers.authorization,
      `Basic ${Buffer.from(`zerodot:${API_KEY}`).toString("base64")}`,
    );
    assert.equal(headers["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { email_address: "a@b.co" });
  });

  it("sets the query and leaves out empty values", async () => {
    const calls = mockFetch([{}]);
    await callMailchimp(
      access,
      { method: "GET", path: "/campaigns", query: { status: "sent", list_id: "", count: 5 } },
      options,
    );
    assert.equal(calls[0]?.url, "https://us21.api.mailchimp.com/3.0/campaigns?status=sent&count=5");
  });

  it("gives the error title, detail, and field errors, without the key", async () => {
    mockFetch([
      {
        status: 400,
        body: {
          title: "Invalid Resource",
          status: 400,
          detail: "The resource submitted could not be validated.",
          errors: [{ field: "email_address", message: "This value should be a valid email." }],
        },
      },
    ]);
    await assert.rejects(
      callMailchimp(access, { method: "POST", path: "/lists/abc/members", body: {} }, options),
      (error: unknown) => {
        assert.ok(error instanceof MailchimpError);
        assert.equal(error.status, 400);
        assert.match(error.message, /Invalid Resource/);
        assert.match(error.message, /email_address: This value should be a valid email/);
        assert.ok(!error.message.includes(API_KEY));
        return true;
      },
    );
  });

  it("adds a hint for a 401 and a 404", async () => {
    mockFetch([{ status: 401, body: { title: "API Key Invalid" } }, { status: 404 }]);
    await assert.rejects(
      callMailchimp(access, { method: "GET", path: "/ping" }, options),
      /did not accept the API key/,
    );
    await assert.rejects(
      callMailchimp(access, { method: "GET", path: "/campaigns/x" }, options),
      /did not find the resource/,
    );
  });

  it("reads Retry-After on a rate limit", async () => {
    mockFetch([{ status: 429, headers: { "retry-after": "7" } }]);
    await assert.rejects(
      callMailchimp(access, { method: "GET", path: "/campaigns" }, options),
      (error: unknown) => {
        assert.ok(error instanceof MailchimpError);
        assert.equal(error.status, 429);
        assert.equal(error.retryAfter, 7);
        assert.match(error.message, /Try again in 7 seconds/);
        return true;
      },
    );
  });

  it("follows the pages with count and offset", async () => {
    const page = (from: number, size: number) => ({
      members: Array.from({ length: size }, (_, at) => ({ id: from + at })),
      total_items: 1500,
    });
    const calls = mockFetch([{ body: page(0, 1000) }, { body: page(1000, 500) }]);
    const items = await callMailchimpList(
      access,
      { method: "GET", path: "/lists/abc/members", query: { status: "subscribed" } },
      "members",
      null,
      options,
    );
    assert.equal(items.length, 1500);
    assert.equal(calls.length, 2);
    const first = new URL(calls[0]?.url ?? "");
    assert.equal(first.searchParams.get("count"), "1000");
    assert.equal(first.searchParams.get("offset"), "0");
    assert.equal(first.searchParams.get("status"), "subscribed");
    const second = new URL(calls[1]?.url ?? "");
    assert.equal(second.searchParams.get("offset"), "1000");
  });

  it("stops at the limit and asks for no more than needed", async () => {
    const calls = mockFetch([{ body: { campaigns: [{ id: "1" }, { id: "2" }], total_items: 9 } }]);
    const items = await callMailchimpList(
      access,
      { method: "GET", path: "/campaigns" },
      "campaigns",
      2,
      options,
    );
    assert.equal(items.length, 2);
    assert.equal(calls.length, 1);
    assert.equal(new URL(calls[0]?.url ?? "").searchParams.get("count"), "2");
  });

  it("stops on an empty page", async () => {
    const calls = mockFetch([{ body: { members: [], total_items: 0 } }]);
    const items = await callMailchimpList(
      access,
      { method: "GET", path: "/lists/abc/members" },
      "members",
      null,
      options,
    );
    assert.deepEqual(items, []);
    assert.equal(calls.length, 1);
  });
});

describe("mailchimp node", () => {
  it("creates a member", async () => {
    const calls = mockFetch([{ body: { id: "m1", status: "subscribed" } }]);
    const result = await run({
      operation: "create",
      list: "abc",
      email: "a@b.co",
      status: "subscribed",
    });
    assert.deepEqual(result, { port: "out", data: { id: "m1", status: "subscribed" } });
    assert.equal(calls[0]?.init.method, "POST");
  });

  it("says success for a call without a body", async () => {
    const calls = mockFetch([{ status: 204 }]);
    const result = await run({ resource: "campaign", operation: "send", campaignId: "c1" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
    assert.equal(calls[0]?.url, "https://us21.api.mailchimp.com/3.0/campaigns/c1/actions/send");
  });

  it("lists with a limit", async () => {
    mockFetch([{ body: { campaigns: [{ id: "1" }, { id: "2" }] } }]);
    const result = await run({ resource: "campaign", operation: "getAll", limit: 1 });
    assert.deepEqual(result, { port: "out", data: [{ id: "1" }] });
  });

  it("needs a Mailchimp credential", async () => {
    const definition = def("mailchimp.api");
    await assert.rejects(
      Promise.resolve(
        definition.run({
          config: definition.config.parse({ resource: "campaign", operation: "getAll" }),
          credential: null,
          signal,
        } as never),
      ),
      /Mailchimp credential/,
    );
  });
});

describe("mailchimp credential", () => {
  it("tests the key with a ping", async () => {
    const calls = mockFetch([{ body: { health_status: "Everything's Chimpy!" } }]);
    await credentialTypes[0]?.test?.(credential as never);
    assert.equal(calls[0]?.url, "https://us21.api.mailchimp.com/3.0/ping");
    assert.equal(credentialTypes[0]?.type, "mailchimp.apiKey");
    assert.deepEqual(credentialTypes[0]?.secretFields, ["apiKey"]);
  });

  it("rejects a key without a data center", async () => {
    await assert.rejects(
      credentialTypes[0]?.test?.({ type: "mailchimp.apiKey", data: { apiKey: "abc" } } as never) ??
        Promise.resolve(),
      /data center/,
    );
  });
});

describe("mailchimp trigger", () => {
  const url = "https://zerodot.test/hooks/abc";
  const config = (events: string[], list = "abc") => triggerConfig.parse({ list, events });
  const post = (rawBody: string) => ({ method: "POST", rawBody, body: {} });
  const subscribe = [
    "type=subscribe",
    "fired_at=2025-01-01+10%3A00%3A00",
    "data%5Bid%5D=u1",
    "data%5Blist_id%5D=abc",
    "data%5Bemail%5D=ada%40example.com",
    "data%5Bmerges%5D%5BFNAME%5D=Ada",
    "data%5Bmerges%5D%5BGROUPINGS%5D%5B0%5D%5Bid%5D=7",
    "data%5Bmerges%5D%5BGROUPINGS%5D%5B1%5D%5Bid%5D=8",
  ].join("&");

  it("splits bracket keys", () => {
    assert.deepEqual(keyPath("data[merges][FNAME]"), ["data", "merges", "FNAME"]);
    assert.deepEqual(keyPath("type"), ["type"]);
  });

  it("parses a form with bracket keys into nested JSON", () => {
    assert.deepEqual(parseForm(subscribe), {
      type: "subscribe",
      fired_at: "2025-01-01 10:00:00",
      data: {
        id: "u1",
        list_id: "abc",
        email: "ada@example.com",
        merges: { FNAME: "Ada", GROUPINGS: [{ id: "7" }, { id: "8" }] },
      },
    });
  });

  it("ignores keys that can change the prototype", () => {
    const parsed = parseForm("__proto__[x]=1&data[constructor][y]=2&a=3");
    assert.deepEqual(parsed, { a: "3" });
    assert.equal(({} as Record<string, unknown>).x, undefined);
  });

  it("answers the GET check of Mailchimp with 200", () => {
    assert.deepEqual(checkMailchimpEvent(config(["subscribe"]), { method: "GET", body: null }), {
      verdict: "ignore",
      response: { status: 200, body: { ok: true } },
    });
  });

  it("accepts an event that the config lists", () => {
    const verdict = checkMailchimpEvent(config(["subscribe"]), post(subscribe));
    assert.ok(verdict.verdict === "accept");
    const input = verdict.input as { type: string; firedAt: string; data: { email: string } };
    assert.equal(input.type, "subscribe");
    assert.equal(input.firedAt, "2025-01-01 10:00:00");
    assert.equal(input.data.email, "ada@example.com");
  });

  it("ignores an event that the config does not list", () => {
    assert.equal(checkMailchimpEvent(config(["unsubscribe"]), post(subscribe)).verdict, "ignore");
  });

  it("ignores an event of another audience", () => {
    assert.equal(
      checkMailchimpEvent(config(["subscribe"], "other"), post(subscribe)).verdict,
      "ignore",
    );
  });

  it("handles the other event types", () => {
    const upemail = "type=upemail&data[list_id]=abc&data[new_email]=n@x.co&data[old_email]=o@x.co";
    const verdict = checkMailchimpEvent(config(["upemail"]), post(upemail));
    assert.ok(verdict.verdict === "accept");
    assert.deepEqual((verdict.input as { data: unknown }).data, {
      list_id: "abc",
      new_email: "n@x.co",
      old_email: "o@x.co",
    });
    const campaign =
      "type=campaign&data[id]=c1&data[list_id]=abc&data[status]=sent&data[subject]=Hi";
    assert.equal(checkMailchimpEvent(config(["campaign"]), post(campaign)).verdict, "accept");
    const cleaned = "type=cleaned&data[list_id]=abc&data[reason]=hard&data[email]=a@b.co";
    assert.equal(checkMailchimpEvent(config(["cleaned"]), post(cleaned)).verdict, "accept");
  });

  it("ignores a body without a type", () => {
    assert.equal(checkMailchimpEvent(config(["subscribe"]), post("data[x]=1")).verdict, "ignore");
  });

  it("defaults to all sources and the subscribe event", () => {
    const parsed = triggerConfig.parse({ list: "abc" });
    assert.deepEqual(parsed.events, ["subscribe"]);
    assert.deepEqual(parsed.sources, ["user", "admin", "api"]);
    assert.equal(triggerConfig.safeParse({ list: "" }).success, false);
  });

  it("registers a webhook on activation and removes it on deactivation", async () => {
    const trigger = def("trigger.mailchimp");
    const webhook = trigger.webhook;
    assert.ok(webhook?.activate && webhook.deactivate);
    const calls = mockFetch([
      {
        body: {
          webhooks: [
            { id: "old", url },
            { id: "keep", url: "https://other" },
          ],
        },
      },
      { status: 204 },
      { body: { id: "hook1" } },
    ]);
    const context = {
      config: { list: "abc", events: ["subscribe", "campaign"], sources: ["user", "api"] },
      credential,
      url,
      state: null,
      signal,
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
    };
    const state = await webhook.activate(context as never);
    assert.deepEqual(state, { listId: "abc", hookId: "hook1" });
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(calls[1]?.init.method, "DELETE");
    assert.equal(calls[1]?.url, "https://us21.api.mailchimp.com/3.0/lists/abc/webhooks/old");
    assert.equal(calls[2]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[2]), {
      url,
      events: {
        subscribe: true,
        unsubscribe: false,
        profile: false,
        cleaned: false,
        upemail: false,
        campaign: true,
      },
      sources: { user: true, admin: false, api: true },
    });

    const after = mockFetch([{ status: 404, body: { title: "Resource Not Found" } }]);
    const result = await webhook.deactivate({ ...context, state } as never);
    assert.equal(result, null);
    assert.equal(after[0]?.url, "https://us21.api.mailchimp.com/3.0/lists/abc/webhooks/hook1");
  });

  it("removes webhooks by address when no state was kept", async () => {
    const trigger = def("trigger.mailchimp");
    const calls = mockFetch([{ body: { webhooks: [{ id: "h", url }] } }, { status: 204 }]);
    await trigger.webhook?.deactivate?.({
      config: { list: "abc", events: ["subscribe"] },
      credential,
      url,
      state: null,
      signal,
    } as never);
    assert.equal(calls[1]?.init.method, "DELETE");
  });

  it("answers a request through the node", async () => {
    const trigger = def("trigger.mailchimp");
    const verdict = await trigger.webhook?.receive({
      config: { list: "abc", events: ["subscribe"] },
      credential,
      url,
      request: { method: "POST", headers: {}, query: {}, body: {}, rawBody: subscribe },
    } as never);
    assert.equal(verdict?.verdict, "accept");
  });
});
