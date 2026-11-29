// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  callMailcheap,
  callMailcheapList,
  MailcheapError,
  mailcheapAccess,
  mailcheapErrorOf,
} from "./api";
import { mailcheapConfig } from "./config";
import { credentialTypes, nodes } from "./index";
import { buildRequest, listOf } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { apiKey: "mc_secret-key" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: "mailcheap.apiKey", data: { apiKey: "mc_secret-key" } };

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

const run = async (config: Record<string, unknown>, input: unknown = null) => {
  const definition = def("mailcheap.api");
  return await definition.run({
    config: definition.config.parse(config),
    input,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

const build = (config: Record<string, unknown>, input: unknown = null) =>
  buildRequest(mailcheapConfig.parse(config), input);

afterEach(() => mock.restoreAll());

describe("mailcheap config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      mailcheapConfig.safeParse({ resource: "domain", operation: "send" }).success,
      false,
    );
    assert.equal(
      mailcheapConfig.safeParse({ resource: "campaign", operation: "send" }).success,
      true,
    );
  });

  it("has the node, the credential, and no trigger", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["mailcheap.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["mailcheap.apiKey"],
    );
  });
});

describe("mailcheap credential", () => {
  it("needs the right type and a key", () => {
    assert.throws(() => mailcheapAccess(null), /needs a MailCheap credential/);
    assert.throws(() => mailcheapAccess({ type: "x", data: {} }), /needs a MailCheap credential/);
    assert.throws(
      () => mailcheapAccess({ type: "mailcheap.apiKey", data: { apiKey: " " } }),
      /no "apiKey"/,
    );
    assert.deepEqual(mailcheapAccess({ type: "mailcheap.apiKey", data: { apiKey: " k " } }), {
      apiKey: "k",
    });
  });

  it("tests with a read of the newsletters", async () => {
    const calls = mockFetch([{ body: { newsletters: [] } }]);
    const test = credentialTypes[0]?.test;
    assert.ok(test);
    await test({ type: "mailcheap.apiKey", data: { apiKey: "mc_x" } } as never);
    assert.equal(calls[0]?.url, "https://mailcheap.ai/api/v1/newsletters");
    assert.equal(calls[0]?.init.method, "GET");
  });
});

describe("mailcheap call", () => {
  it("sends the key, a JSON body, and the query", async () => {
    const calls = mockFetch([{ body: { id: "c1" } }]);
    const answer = await callMailcheap(
      access,
      { method: "POST", path: "/campaigns", query: { a: "1", b: "" }, body: { subject: "Hi" } },
      options,
    );
    assert.deepEqual(answer, { id: "c1" });
    const call = calls[0];
    assert.equal(call?.url, "https://mailcheap.ai/api/v1/campaigns?a=1");
    const headers = call?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, "Bearer mc_secret-key");
    assert.equal(headers["content-type"], "application/json");
    assert.deepEqual(bodyOf(call), { subject: "Hi" });
  });

  it("sends no body for a GET and a DELETE", async () => {
    const calls = mockFetch([{}, {}]);
    await callMailcheap(access, { method: "GET", path: "/x" }, options);
    await callMailcheap(access, { method: "DELETE", path: "/x" }, options);
    assert.equal(calls[0]?.init.body, undefined);
    assert.equal(calls[1]?.init.body, undefined);
  });

  it("builds an error from the error shape, with hint and reason, without the key", async () => {
    mockFetch([
      {
        status: 400,
        body: {
          error: { code: "validation_failed", message: "bad email", reason: "address_rejected" },
        },
      },
    ]);
    await assert.rejects(
      callMailcheap(access, { method: "POST", path: "/contacts", body: {} }, options),
      (error: unknown) => {
        assert.ok(error instanceof MailcheapError);
        assert.equal(error.status, 400);
        assert.equal(error.code, "validation_failed");
        assert.match(error.message, /bad email/);
        assert.match(error.message, /Reason: address_rejected/);
        assert.doesNotMatch(error.message, /mc_secret/);
        return true;
      },
    );
  });

  it("adds a hint for known codes", () => {
    const error = mailcheapErrorOf("GET /campaigns", 404, {
      error: { code: "not_found", message: "no campaign" },
    });
    assert.match(error.message, /did not find the resource/);
    assert.match(error.message, /Error code not_found/);
  });

  it("reads Retry-After on a rate limit", async () => {
    mockFetch([{ status: 429, body: {}, headers: { "retry-after": "12" } }]);
    await assert.rejects(
      callMailcheap(access, { method: "GET", path: "/contacts" }, options),
      (error: unknown) => {
        assert.ok(error instanceof MailcheapError);
        assert.equal(error.status, 429);
        assert.equal(error.retryAfter, 12);
        assert.match(error.message, /Try again in 12 seconds/);
        return true;
      },
    );
  });

  it("handles an answer that is not JSON", async () => {
    mock.method(globalThis, "fetch", async () => new Response("oops", { status: 502 }));
    await assert.rejects(
      callMailcheap(access, { method: "GET", path: "/contacts" }, options),
      /failed \(502\)/,
    );
  });
});

describe("mailcheap lists", () => {
  it("follows the cursor until the last page", async () => {
    const calls = mockFetch([
      { body: { contacts: [{ id: 1 }, { id: 2 }], nextCursor: "c2" } },
      { body: { contacts: [{ id: 3 }], nextCursor: null } },
    ]);
    const items = await callMailcheapList(
      access,
      { method: "GET", path: "/contacts", query: { tag: "vip" } },
      { itemsKey: "contacts", mode: "cursor", pageMax: 100 },
      null,
      options,
    );
    assert.equal(items.length, 3);
    assert.match(calls[0]?.url ?? "", /limit=100/);
    assert.match(calls[0]?.url ?? "", /tag=vip/);
    assert.doesNotMatch(calls[0]?.url ?? "", /cursor=/);
    assert.match(calls[1]?.url ?? "", /cursor=c2/);
  });

  it("stops at the limit and asks for a small page", async () => {
    const calls = mockFetch([{ body: { contacts: [{ id: 1 }, { id: 2 }], nextCursor: "c2" } }]);
    const items = await callMailcheapList(
      access,
      { method: "GET", path: "/contacts" },
      { itemsKey: "contacts", mode: "cursor", pageMax: 100 },
      2,
      options,
    );
    assert.equal(items.length, 2);
    assert.equal(calls.length, 1);
    assert.match(calls[0]?.url ?? "", /limit=2/);
  });

  it("stops when the cursor does not move", async () => {
    const calls = mockFetch([
      { body: { images: [{ id: 1 }], nextCursor: "same" } },
      { body: { images: [{ id: 2 }], nextCursor: "same" } },
      { body: { images: [{ id: 3 }], nextCursor: "same" } },
    ]);
    const items = await callMailcheapList(
      access,
      { method: "GET", path: "/images" },
      { itemsKey: "images", mode: "cursor" },
      null,
      options,
    );
    assert.equal(items.length, 2);
    assert.equal(calls.length, 2);
  });

  it("uses one call with limit for a limit list", async () => {
    const calls = mockFetch([{ body: { campaigns: [{ id: 1 }, { id: 2 }, { id: 3 }] } }]);
    const items = await callMailcheapList(
      access,
      { method: "GET", path: "/campaigns" },
      { itemsKey: "campaigns", mode: "limit", pageMax: 200 },
      2,
      options,
    );
    assert.equal(items.length, 2);
    assert.match(calls[0]?.url ?? "", /limit=2/);
  });

  it("uses one call without limit for an all list, and cuts it", async () => {
    const calls = mockFetch([{ body: { segments: [{ id: 1 }, { id: 2 }] } }]);
    const items = await callMailcheapList(
      access,
      { method: "GET", path: "/segments" },
      { itemsKey: "segments", mode: "all" },
      1,
      options,
    );
    assert.equal(items.length, 1);
    assert.equal(calls[0]?.url, "https://mailcheap.ai/api/v1/segments");
  });
});

describe("mailcheap request building", () => {
  it("splits a comma list", () => {
    assert.deepEqual(listOf(" a, b ,,c"), ["a", "b", "c"]);
    assert.deepEqual(listOf(undefined), []);
  });

  it("creates a campaign", () => {
    const { call } = build({
      resource: "campaign",
      operation: "create",
      newsletter: "my-news",
      subject: "Hello",
      content: "# Hi",
      format: "markdown",
      additionalFields: {
        previewText: "Look",
        publishTo: "email",
        segmentId: "seg1",
        authorId: "au1",
        archiveSlug: "hello",
        revision: 3,
      },
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/campaigns");
    assert.deepEqual(call.body, {
      newsletter: "my-news",
      subject: "Hello",
      previewText: "Look",
      format: "markdown",
      content: "# Hi",
      archiveSlug: "hello",
      segment: "seg1",
      publishTo: "email",
      author: "au1",
    });
  });

  it("updates a campaign with a revision, and leaves out the format without content", () => {
    const { call } = build({
      resource: "campaign",
      operation: "update",
      campaignId: "c/1",
      subject: "New",
      additionalFields: { revision: 4, archiveSlug: "ignored" },
    });
    assert.equal(call.method, "PATCH");
    assert.equal(call.path, "/campaigns/c%2F1");
    assert.deepEqual(call.body, { subject: "New", revision: 4 });
  });

  it("needs a campaign ID", () => {
    assert.throws(() => build({ resource: "campaign", operation: "get" }), /needs "campaignId"/);
  });

  it("lists campaigns by status", () => {
    const request = build({ resource: "campaign", operation: "getAll", campaignStatus: "sent" });
    assert.deepEqual(request.call.query, { newsletter: undefined, status: "sent" });
    assert.deepEqual(request.list, { itemsKey: "campaigns", mode: "limit", pageMax: 200 });
  });

  it("schedules a campaign", () => {
    const { call } = build({
      resource: "campaign",
      operation: "schedule",
      campaignId: "c1",
      scheduledAt: "2026-10-20T09:00",
      sendOptions: { timeZone: "America/Chicago", audienceLimit: 500, checkTips: true },
    });
    assert.equal(call.path, "/campaigns/c1/schedule");
    assert.deepEqual(call.body, {
      scheduledAt: "2026-10-20T09:00",
      timeZone: "America/Chicago",
      audienceLimit: 500,
      checkTips: true,
    });
    assert.throws(
      () => build({ resource: "campaign", operation: "schedule", campaignId: "c1" }),
      /needs "scheduledAt"/,
    );
  });

  it("sends a campaign and ignores the time zone", () => {
    const { call } = build({
      resource: "campaign",
      operation: "send",
      campaignId: "c1",
      sendOptions: { timeZone: "Europe/Paris", segmentId: "s1" },
    });
    assert.equal(call.path, "/campaigns/c1/send");
    assert.deepEqual(call.body, { segment: "s1" });
  });

  it("builds the state calls of a campaign", () => {
    for (const operation of ["duplicate", "unschedule", "pause", "resume"]) {
      const { call } = build({ resource: "campaign", operation, campaignId: "c1" });
      assert.equal(call.method, "POST");
      assert.equal(call.path, `/campaigns/c1/${operation}`);
    }
    assert.equal(
      build({ resource: "campaign", operation: "sendMore", campaignId: "c1", additional: 2000 })
        .call.path,
      "/campaigns/c1/send-more",
    );
    assert.equal(
      build({ resource: "campaign", operation: "getReport", campaignId: "c1" }).call.path,
      "/campaigns/c1/report",
    );
    assert.equal(
      build({ resource: "campaign", operation: "delete", campaignId: "c1" }).call.method,
      "DELETE",
    );
  });

  it("sends a test to at most 5 addresses", () => {
    const { call } = build({
      resource: "campaign",
      operation: "sendTest",
      campaignId: "c1",
      testOptions: { to: "a@x.com, b@x.com", saveAsDefault: true },
    });
    assert.deepEqual(call.body, { to: ["a@x.com", "b@x.com"], saveAsDefault: true });
    assert.throws(
      () =>
        build({
          resource: "campaign",
          operation: "sendTest",
          campaignId: "c1",
          testOptions: { to: "1@x.com,2@x.com,3@x.com,4@x.com,5@x.com,6@x.com" },
        }),
      /at most 5/,
    );
  });

  it("gets the recipients with a filter and a cursor list", () => {
    const request = build({
      resource: "campaign",
      operation: "getRecipients",
      campaignId: "c1",
      recipientFilter: "clicked",
    });
    assert.deepEqual(request.call.query, { filter: "clicked" });
    assert.equal(request.list?.mode, "cursor");
  });

  it("adds a contact", () => {
    const { call } = build({
      resource: "contact",
      operation: "create",
      email: " ada@example.com ",
      contactFields: {
        firstName: "Ada",
        tags: "VIP, early",
        fields: '{"company":"Acme"}',
        resubscribe: true,
      },
    });
    assert.equal(call.path, "/contacts");
    assert.deepEqual(call.body, {
      email: "ada@example.com",
      firstName: "Ada",
      tags: ["VIP", "early"],
      fields: { company: "Acme" },
      resubscribe: true,
    });
  });

  it("checks the JSON of the custom fields", () => {
    assert.throws(
      () =>
        build({
          resource: "contact",
          operation: "create",
          email: "a@x.com",
          contactFields: { fields: "nope" },
        }),
      /must be JSON/,
    );
    assert.throws(
      () =>
        build({
          resource: "contact",
          operation: "create",
          email: "a@x.com",
          contactFields: { fields: "[1]" },
        }),
      /must be a JSON object/,
    );
  });

  it("encodes an email in the path and passes the newsletter", () => {
    const { call } = build({
      resource: "contact",
      operation: "get",
      contactId: "a+b@x.com",
      newsletter: "news",
    });
    assert.equal(call.path, "/contacts/a%2Bb%40x.com");
    assert.deepEqual(call.query, { newsletter: "news" });
  });

  it("lists contacts with filters", () => {
    const request = build({
      resource: "contact",
      operation: "getAll",
      filters: { status: "active", tag: "vip", segmentId: "s1", signedUpSince: "2026-01-01" },
    });
    assert.deepEqual(request.call.query, {
      newsletter: undefined,
      status: "active",
      segment: "s1",
      tag: "vip",
      source: undefined,
      signedUpSince: "2026-01-01",
      signedUpBefore: undefined,
      search: undefined,
    });
  });

  it("updates a contact: tags replace, an empty first name removes", () => {
    const { call } = build({
      resource: "contact",
      operation: "update",
      contactId: "c1",
      contactFields: { firstName: "", tags: "" },
    });
    assert.equal(call.method, "PATCH");
    assert.equal(call.path, "/contacts/c1/details");
    assert.deepEqual(call.body, { firstName: "", tags: [] });
  });

  it("updates the status with consent", () => {
    const { call } = build({
      resource: "contact",
      operation: "updateStatus",
      contactId: "c1",
      status: "active",
      consent: true,
    });
    assert.equal(call.path, "/contacts/c1");
    assert.deepEqual(call.body, { status: "active", consent: true });
  });

  it("tags and untags many contacts", () => {
    const add = build({
      resource: "contact",
      operation: "addTags",
      contacts: "a@x.com,b@x.com",
      tags: "vip",
    });
    assert.equal(add.call.path, "/contacts/tag");
    assert.deepEqual(add.call.body, { contacts: ["a@x.com", "b@x.com"], tags: ["vip"] });
    const remove = build({
      resource: "contact",
      operation: "removeTags",
      contacts: "a@x.com",
      tags: "vip",
    });
    assert.equal(remove.call.path, "/contacts/untag");
    assert.throws(
      () => build({ resource: "contact", operation: "addTags", contacts: "a@x.com" }),
      /needs "tags"/,
    );
    assert.throws(
      () =>
        build({
          resource: "contact",
          operation: "addTags",
          contacts: "a@x.com",
          tags: "1,2,3,4,5,6,7,8,9,10,11",
        }),
      /at most 10 tags/,
    );
  });

  it("creates and counts a segment", () => {
    const conditions = '[{"field":"tags","op":"has","value":"vip"}]';
    const create = build({
      resource: "segment",
      operation: "create",
      name: "VIPs",
      match: "any",
      conditions,
    });
    assert.deepEqual(create.call.body, {
      name: "VIPs",
      match: "any",
      conditions: [{ field: "tags", op: "has", value: "vip" }],
    });
    const count = build({ resource: "segment", operation: "count", conditions });
    assert.equal(count.call.path, "/segments/count");
    assert.throws(
      () => build({ resource: "segment", operation: "create", name: "x", conditions: "[]" }),
      /at least one condition/,
    );
    assert.throws(
      () => build({ resource: "segment", operation: "create", name: "x", conditions: "{}" }),
      /must be a JSON array/,
    );
    assert.throws(
      () => build({ resource: "segment", operation: "create", conditions }),
      /needs "name"/,
    );
  });

  it("updates a segment without conditions", () => {
    const { call } = build({
      resource: "segment",
      operation: "update",
      segmentId: "s1",
      name: "New name",
    });
    assert.equal(call.method, "PATCH");
    assert.deepEqual(call.body, { name: "New name", match: "all" });
  });

  it("builds authors", () => {
    const create = build({
      resource: "author",
      operation: "create",
      name: "Ada",
      authorFields: { email: "ada@x.com", showOnWeb: false, isDefault: true },
    });
    assert.deepEqual(create.call.body, { name: "Ada", email: "ada@x.com", showOnWeb: false });
    const update = build({
      resource: "author",
      operation: "update",
      authorId: "a1",
      authorFields: { isDefault: true },
    });
    assert.equal(update.call.path, "/authors/a1");
    assert.deepEqual(update.call.body, { isDefault: true });
    assert.equal(
      build({ resource: "author", operation: "delete", authorId: "a1" }).call.method,
      "DELETE",
    );
  });

  it("builds newsletter, automation, and domain calls", () => {
    assert.equal(
      build({ resource: "newsletter", operation: "get", newsletterId: "my news" }).call.path,
      "/newsletters/my%20news",
    );
    assert.equal(build({ resource: "newsletter", operation: "getAll" }).list?.mode, "all");
    assert.equal(
      build({ resource: "automation", operation: "turnOn", automationId: "a1" }).call.path,
      "/automations/a1/on",
    );
    assert.equal(
      build({ resource: "automation", operation: "turnOff", automationId: "a1" }).call.path,
      "/automations/a1/off",
    );
    assert.deepEqual(
      build({
        resource: "automation",
        operation: "addContact",
        automationId: "a1",
        contactId: "x@y.com",
      }).call.body,
      { contact: "x@y.com" },
    );
    assert.equal(
      build({
        resource: "automation",
        operation: "removeContact",
        automationId: "a1",
        contactId: "x@y.com",
      }).call.path,
      "/automations/a1/people/x%40y.com",
    );
    assert.deepEqual(
      build({ resource: "domain", operation: "add", domain: "example.com" }).call.body,
      { domain: "example.com" },
    );
    assert.equal(
      build({ resource: "domain", operation: "check", domainId: "d1" }).call.path,
      "/domains/d1/check",
    );
    assert.equal(
      build({ resource: "domain", operation: "remove", domainId: "d1" }).call.method,
      "DELETE",
    );
  });

  it("uploads an image from binary data", () => {
    const input = {
      binary: { data: { data: "aGk=", mimeType: "image/png", fileName: "logo.png" } },
    };
    const { call } = build({ resource: "image", operation: "upload" }, input);
    assert.equal(call.path, "/images");
    assert.deepEqual(call.body, {
      base64: "aGk=",
      fileName: "logo.png",
      contentType: "image/png",
    });
  });

  it("refuses a file that is not an image", () => {
    const input = { binary: { data: { data: "aGk=", mimeType: "application/pdf" } } };
    assert.throws(() => build({ resource: "image", operation: "upload" }, input), /not allowed/);
  });

  it("uploads an image from a URL, and needs https", () => {
    const { call } = build({
      resource: "image",
      operation: "upload",
      imageSource: "url",
      imageUrl: "https://x.com/a.png",
      fileName: "a.png",
    });
    assert.deepEqual(call.body, { url: "https://x.com/a.png", fileName: "a.png" });
    assert.throws(
      () =>
        build({
          resource: "image",
          operation: "upload",
          imageSource: "url",
          imageUrl: "http://x.com/a.png",
        }),
      /https/,
    );
  });
});

describe("mailcheap node run", () => {
  it("runs a get and returns the answer", async () => {
    const calls = mockFetch([{ body: { id: "c1", subject: "Hi" } }]);
    const result = await run({ resource: "campaign", operation: "get", campaignId: "c1" });
    assert.deepEqual(result, { port: "out", data: { id: "c1", subject: "Hi" } });
    assert.equal(calls[0]?.url, "https://mailcheap.ai/api/v1/campaigns/c1");
  });

  it("returns a list with the limit", async () => {
    mockFetch([{ body: { contacts: [{ id: "1" }, { id: "2" }, { id: "3" }], nextCursor: null } }]);
    const result = await run({ resource: "contact", operation: "getAll", limit: 2 });
    assert.deepEqual(result, { port: "out", data: [{ id: "1" }, { id: "2" }] });
  });

  it("returns all items", async () => {
    const calls = mockFetch([
      { body: { contacts: [{ id: "1" }], nextCursor: "n" } },
      { body: { contacts: [{ id: "2" }], nextCursor: null } },
    ]);
    const result = await run({ resource: "contact", operation: "getAll", returnAll: true });
    assert.deepEqual(result, { port: "out", data: [{ id: "1" }, { id: "2" }] });
    assert.equal(calls.length, 2);
  });

  it("uploads from the binary input", async () => {
    const calls = mockFetch([{ status: 201, body: { id: "i1", url: "https://x/i.png" } }]);
    await run(
      { resource: "image", operation: "upload" },
      { binary: { data: { data: "aGk=", mimeType: "image/jpeg", fileName: "a.jpg" } } },
    );
    assert.deepEqual(bodyOf(calls[0]), {
      base64: "aGk=",
      fileName: "a.jpg",
      contentType: "image/jpeg",
    });
  });

  it("fails with the MailCheap message", async () => {
    mockFetch([{ status: 409, body: { error: { code: "conflict", message: "Already sent" } } }]);
    await assert.rejects(
      run({ resource: "campaign", operation: "send", campaignId: "c1" }),
      /Already sent.*Error code conflict/,
    );
  });

  it("fails without a credential of the right type", async () => {
    const definition = def("mailcheap.api");
    await assert.rejects(
      Promise.resolve(
        definition.run({
          config: definition.config.parse({ resource: "newsletter", operation: "getAll" }),
          input: null,
          credential: null,
          signal,
          scope: {},
          tables: null,
          sandbox: null,
        } as never),
      ),
      /needs a MailCheap credential/,
    );
  });
});
