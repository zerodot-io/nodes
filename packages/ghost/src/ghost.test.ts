// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  adminToken,
  callGhost,
  callGhostList,
  GhostError,
  ghostAccess,
  siteUrlOf,
  urlOf,
} from "./api";
import { ghostConfig, WEBHOOK_EVENTS } from "./config";
import { ghostAdminCredential, ghostContentCredential } from "./credential";
import { downloadFile, isBlockedAddress } from "./download";
import { credentialTypes, nodes } from "./index";
import { unwrap } from "./node";
import { buildRequest, csv } from "./request";
import {
  checkGhostEvent,
  EVENT_TYPES,
  eventOf,
  ghostSignature,
  targetOf,
  triggerConfig,
  verifyGhostRequest,
} from "./trigger";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const SECRET_HEX = "0123456789abcdef0123456789abcdef";
const KEY = `64f0aa11bb22cc33dd44ee55:${SECRET_HEX}`;
const SITE = "https://blog.example.com";
const admin = { kind: "admin", url: SITE, apiKey: KEY, version: "v5.0" } as const;
const content = { kind: "content", url: SITE, key: "content-key", version: "v5.0" } as const;
type Cred = { type: string; data: Record<string, unknown> };
const adminCredential: Cred = {
  type: "ghost.adminApi",
  data: { url: SITE, apiKey: KEY, apiVersion: "v5.0" },
};
const contentCredential: Cred = {
  type: "ghost.contentApi",
  data: { url: SITE, key: "content-key", apiVersion: "v5.0" },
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
    return new Response(answer.status === 204 ? null : JSON.stringify(answer.body ?? {}), {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const run = async (
  config: Record<string, unknown>,
  input: unknown = null,
  credential: Cred = adminCredential,
) => {
  const definition = def("ghost.api");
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

const build = (config: Record<string, unknown>) => buildRequest(ghostConfig.parse(config));

afterEach(() => mock.restoreAll());

/** The selects of a schema: each enum, with its labels and hints (also in nested objects). */
type Select = { path: string; values: string[]; meta: { labels?: unknown; hints?: unknown } };
function selectsOf(schema: unknown, path: string, inherited: unknown, out: Select[]): Select[] {
  if (typeof schema !== "object" || schema === null) return out;
  const node = schema as {
    meta?: () => unknown;
    options?: unknown;
    shape?: Record<string, unknown>;
    def?: { innerType?: unknown; element?: unknown };
  };
  const own = typeof node.meta === "function" ? node.meta() : undefined;
  const meta = own ?? inherited;
  if (Array.isArray(node.options)) {
    out.push({ path, values: node.options.map(String), meta: (meta ?? {}) as Select["meta"] });
  }
  if (node.shape) {
    for (const [key, child] of Object.entries(node.shape)) {
      selectsOf(child, path ? `${path}.${key}` : key, undefined, out);
    }
  }
  if (node.def?.innerType) selectsOf(node.def.innerType, path, meta, out);
  if (node.def?.element) selectsOf(node.def.element, path, meta, out);
  return out;
}

describe("ghost config", () => {
  it("checks that the operation belongs to the resource and the API", () => {
    assert.equal(ghostConfig.safeParse({ resource: "tier", operation: "delete" }).success, false);
    assert.equal(ghostConfig.safeParse({ resource: "tier", operation: "update" }).success, true);
    assert.equal(
      ghostConfig.safeParse({ source: "contentApi", resource: "post", operation: "create" })
        .success,
      false,
    );
    assert.equal(
      ghostConfig.safeParse({ source: "contentApi", resource: "settings", operation: "get" })
        .success,
      true,
    );
    // Author and settings only exist in the Content API.
    assert.equal(ghostConfig.safeParse({ resource: "author", operation: "get" }).success, false);
  });

  it("has a label and a hint for each option of each select", () => {
    const selects = selectsOf(ghostConfig, "", undefined, []);
    assert.ok(selects.length >= 20);
    for (const select of selects) {
      const labels = select.meta.labels as Record<string, string> | undefined;
      const hints = select.meta.hints as Record<string, string> | undefined;
      for (const value of select.values) {
        assert.ok(labels?.[value], `${select.path}.${value} label`);
        assert.ok(hints?.[value], `${select.path}.${value} hint`);
      }
    }
    const resource = selects.find((select) => select.path === "resource");
    assert.equal(resource?.values.length, 13);
  });

  it("has a label and a hint for each trigger event", () => {
    const selects = selectsOf(triggerConfig, "", undefined, []);
    const events = selects.find((select) => select.path === "events");
    assert.equal(events?.values.length, WEBHOOK_EVENTS.length);
    assert.equal(EVENT_TYPES.length, 29);
    for (const event of EVENT_TYPES) {
      const meta = events?.meta as {
        labels?: Record<string, string>;
        hints?: Record<string, string>;
      };
      assert.ok(meta.labels?.[event], `${event} label`);
      assert.ok(meta.hints?.[event], `${event} hint`);
    }
  });
});

describe("ghost admin token", () => {
  const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString());

  it("makes a JWT with the key ID, the audience, and a life of 5 minutes", () => {
    const now = 1_700_000_000_000;
    const [header, payload, signature] = adminToken(KEY, now).split(".");
    assert.deepEqual(decode(header ?? ""), {
      alg: "HS256",
      typ: "JWT",
      kid: "64f0aa11bb22cc33dd44ee55",
    });
    assert.deepEqual(decode(payload ?? ""), {
      iat: 1_700_000_000,
      exp: 1_700_000_300,
      aud: "/admin/",
    });
    const expected = createHmac("sha256", Buffer.from(SECRET_HEX, "hex"))
      .update(`${header}.${payload}`)
      .digest("base64url");
    assert.equal(signature, expected);
  });

  it("refuses a key that has no hex secret", () => {
    assert.throws(() => adminToken("nocolon"), /id:secret/);
    assert.throws(() => adminToken("id:zz-not-hex"), /id:secret/);
    assert.throws(() => adminToken("a:b:c"), /id:secret/);
  });
});

describe("ghost api", () => {
  it("builds the address for each API", () => {
    assert.equal(
      urlOf(admin, {
        method: "GET",
        path: "/posts/",
        query: { include: ["authors", "tags"], page: 2 },
      }).href,
      `${SITE}/ghost/api/admin/posts/?include=authors%2Ctags&page=2`,
    );
    assert.equal(
      urlOf(content, { method: "GET", path: "/posts/slug/hi/", query: { fields: "" } }).href,
      `${SITE}/ghost/api/content/posts/slug/hi/?key=content-key`,
    );
  });

  it("cleans the site address", () => {
    assert.equal(siteUrlOf("https://a.example.com/"), "https://a.example.com");
    assert.equal(siteUrlOf("https://a.example.com/blog/ghost/"), "https://a.example.com/blog");
    assert.throws(() => siteUrlOf("ftp://a.example.com"), /https/);
    assert.throws(() => siteUrlOf("nope"), /valid address/);
  });

  it("checks the credential type and the fields", () => {
    assert.throws(() => ghostAccess(null, "admin"), /Admin API credential/);
    assert.throws(() => ghostAccess(adminCredential, "content"), /Content API credential/);
    assert.throws(
      () => ghostAccess({ type: "ghost.adminApi", data: { url: SITE } }, "admin"),
      /no "apiKey"/,
    );
    assert.equal(
      ghostAccess({ type: "ghost.adminApi", data: { url: SITE, apiKey: KEY } }, "admin").kind ===
        "admin",
      true,
    );
  });

  it("sends the Ghost token and the version, and a content call has the key in the query", async () => {
    const calls = mockFetch([{ body: { posts: [] } }, { body: { posts: [] } }]);
    await callGhost(admin, { method: "GET", path: "/posts/" }, options);
    await callGhost(content, { method: "GET", path: "/posts/" }, options);
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.match(headers.authorization ?? "", /^Ghost [\w-]+\.[\w-]+\.[\w-]+$/);
    assert.equal(headers["accept-version"], "v5.0");
    const contentHeaders = calls[1]?.init.headers as Record<string, string>;
    assert.equal(contentHeaders.authorization, undefined);
    assert.equal(contentHeaders["accept-version"], "v5.0");
    assert.ok(calls[1]?.url.includes("key=content-key"));
  });

  it("gives the error of Ghost with a hint, and not the key", async () => {
    mockFetch([
      {
        status: 422,
        body: {
          errors: [{ message: "Validation error", context: "Title is required", code: "X" }],
        },
      },
    ]);
    await assert.rejects(
      callGhost(admin, { method: "POST", path: "/posts/", body: {} }, options),
      (error: unknown) => {
        assert.ok(error instanceof GhostError);
        assert.equal(error.status, 422);
        assert.match(error.message, /Validation error. Title is required/);
        assert.match(error.message, /Error code X/);
        assert.ok(!error.message.includes(SECRET_HEX));
        return true;
      },
    );
  });

  it("follows the pages of a list", async () => {
    const calls = mockFetch([
      { body: { posts: [{ id: "1" }, { id: "2" }], meta: { pagination: { next: 2 } } } },
      { body: { posts: [{ id: "3" }], meta: { pagination: { next: null } } } },
    ]);
    const items = await callGhostList(
      admin,
      { method: "GET", path: "/posts/" },
      "posts",
      null,
      options,
    );
    assert.equal(items.length, 3);
    assert.ok(calls[0]?.url.includes("limit=100"));
    assert.ok(calls[1]?.url.includes("page=2"));
  });

  it("stops at the limit", async () => {
    const calls = mockFetch([
      { body: { tags: [{ id: "1" }, { id: "2" }], meta: { pagination: { next: 2 } } } },
    ]);
    const items = await callGhostList(admin, { method: "GET", path: "/tags/" }, "tags", 1, options);
    assert.equal(items.length, 1);
    assert.equal(calls.length, 1);
    assert.ok(calls[0]?.url.includes("limit=1"));
  });
});

describe("ghost request: post and page", () => {
  it("creates a post from HTML with newsletter and segment", () => {
    const request = build({
      operation: "create",
      title: "Hello",
      content: "<p>Hi</p>",
      status: "published",
      postFields: {
        tags: "News, Updates",
        authors: "ada@example.com",
        featured: false,
        newsletter: "weekly",
        emailSegment: "status:free",
        customExcerpt: "",
      },
    });
    assert.equal(request.call.method, "POST");
    assert.equal(request.call.path, "/posts/");
    assert.deepEqual(request.call.query, {
      source: "html",
      newsletter: "weekly",
      email_segment: "status:free",
    });
    assert.deepEqual(request.call.body, {
      posts: [
        {
          title: "Hello",
          html: "<p>Hi</p>",
          status: "published",
          tags: ["News", "Updates"],
          authors: ["ada@example.com"],
          featured: false,
        },
      ],
    });
  });

  it("sends Lexical content without the source query", () => {
    const request = build({
      operation: "create",
      title: "T",
      content: '{"root":{}}',
      contentFormat: "lexical",
    });
    assert.equal(request.call.query?.source, undefined);
    assert.deepEqual(request.call.body, { posts: [{ title: "T", lexical: '{"root":{}}' }] });
  });

  it("needs a title to create, and a time to schedule", () => {
    assert.throws(() => build({ operation: "create" }), /needs "title"/);
    assert.throws(
      () => build({ operation: "create", title: "T", status: "scheduled" }),
      /needs "publishedAt"/,
    );
  });

  it("updates with updated_at when it is set, and asks for it when it is not", () => {
    const given = build({
      operation: "update",
      itemId: "abc123",
      title: "New",
      updatedAt: "2024-01-01T00:00:00.000Z",
      postFields: { saveRevision: true },
    });
    assert.equal(given.prefetch, undefined);
    assert.equal(given.call.method, "PUT");
    assert.equal(given.call.path, "/posts/abc123/");
    assert.equal(given.call.query?.save_revision, true);
    assert.deepEqual(given.call.body, {
      posts: [{ title: "New", updated_at: "2024-01-01T00:00:00.000Z" }],
    });
    const fetched = build({ resource: "page", operation: "update", itemId: "abc123", title: "N" });
    assert.equal(fetched.call.path, "/pages/abc123/");
    assert.deepEqual(fetched.prefetch?.call, {
      method: "GET",
      path: "/pages/abc123/",
      query: { fields: "updated_at" },
    });
  });

  it("gets by ID or by slug, and a bad ID is refused", () => {
    assert.equal(build({ operation: "get", itemId: "abc" }).call.path, "/posts/abc/");
    const bySlug = build({
      operation: "get",
      identifyBy: "slug",
      slug: "hello-world",
      getOptions: { include: "authors,tags", formats: ["html", "plaintext"] },
    });
    assert.equal(bySlug.call.path, "/posts/slug/hello-world/");
    assert.deepEqual(bySlug.call.query, {
      include: "authors,tags",
      fields: undefined,
      formats: ["html", "plaintext"],
    });
    assert.throws(() => build({ operation: "get", itemId: "../x" }), /not an ID/);
    assert.throws(() => build({ operation: "get", identifyBy: "slug", slug: "a/b" }), /not a slug/);
    assert.throws(() => build({ operation: "get" }), /needs "itemId"/);
  });

  it("lists with filter and order, and deletes and copies", () => {
    const list = build({
      resource: "page",
      operation: "getAll",
      listOptions: { filter: "tag:news", order: "title asc" },
    });
    assert.equal(list.list, true);
    assert.equal(list.key, "pages");
    assert.equal(list.call.query?.filter, "tag:news");
    assert.equal(list.call.query?.order, "title asc");
    assert.equal(build({ operation: "delete", itemId: "p1" }).call.method, "DELETE");
    const copy = build({ resource: "page", operation: "copy", itemId: "p1" });
    assert.equal(copy.call.method, "POST");
    assert.equal(copy.call.path, "/pages/p1/copy/");
  });
});

describe("ghost request: other resources", () => {
  it("creates and updates a tag", () => {
    const create = build({
      resource: "tag",
      operation: "create",
      name: "News",
      tagFields: { description: "All news", accentColor: "#ff0000" },
    });
    assert.deepEqual(create.call.body, {
      tags: [{ name: "News", description: "All news", accent_color: "#ff0000" }],
    });
    assert.throws(() => build({ resource: "tag", operation: "create" }), /needs "name"/);
    const update = build({ resource: "tag", operation: "update", itemId: "t1", name: "Old" });
    assert.equal(update.call.method, "PUT");
    assert.equal(update.call.path, "/tags/t1/");
    assert.equal(update.prefetch, undefined);
  });

  it("creates a tier with prices and benefits", () => {
    const { call } = build({
      resource: "tier",
      operation: "create",
      name: "Gold",
      tierFields: {
        currency: "usd",
        monthlyPrice: 500,
        yearlyPrice: 5000,
        benefits: "A, B",
        trialDays: 0,
      },
    });
    assert.deepEqual(call.body, {
      tiers: [
        {
          name: "Gold",
          benefits: ["A", "B"],
          currency: "usd",
          monthly_price: 500,
          yearly_price: 5000,
          trial_days: 0,
        },
      ],
    });
  });

  it("creates a newsletter and can subscribe the members", () => {
    const { call } = build({
      resource: "newsletter",
      operation: "create",
      name: "Weekly",
      newsletterFields: { senderReplyTo: "support", optInExisting: true, subscribeOnSignup: false },
    });
    assert.equal(call.path, "/newsletters/");
    assert.equal(call.query?.opt_in_existing, true);
    assert.deepEqual(call.body, {
      newsletters: [{ name: "Weekly", sender_reply_to: "support", subscribe_on_signup: false }],
    });
  });

  it("creates an offer with the tier", () => {
    const { call } = build({
      resource: "offer",
      operation: "create",
      name: "Spring",
      offerFields: { code: "spring" },
      offerCreateFields: {
        type: "percent",
        amount: 20,
        cadence: "month",
        duration: "once",
        tierId: "tier1",
      },
    });
    assert.deepEqual(call.body, {
      offers: [
        {
          name: "Spring",
          code: "spring",
          type: "percent",
          amount: 20,
          cadence: "month",
          duration: "once",
          tier: { id: "tier1" },
        },
      ],
    });
    assert.throws(
      () => build({ resource: "offer", operation: "create", name: "X" }),
      /needs "code"/,
    );
  });

  it("changes only the fields of an offer that Ghost lets change", () => {
    const { call } = build({
      resource: "offer",
      operation: "update",
      itemId: "o1",
      name: "New",
      offerFields: { code: "c", displayTitle: "T", displayDescription: "D", status: "archived" },
      offerCreateFields: { type: "fixed", amount: 5, cadence: "year", tierId: "t1" },
    });
    assert.equal(call.method, "PUT");
    assert.deepEqual(call.body, {
      offers: [
        {
          name: "New",
          code: "c",
          display_title: "T",
          display_description: "D",
          status: "archived",
        },
      ],
    });
  });

  it("creates, updates, filters, and deletes members", () => {
    const create = build({
      resource: "member",
      operation: "create",
      email: " ada@example.com ",
      name: "Ada",
      memberFields: { labels: "VIP, Beta", newsletters: "n1", subscribed: true },
    });
    assert.deepEqual(create.call.body, {
      members: [
        {
          email: "ada@example.com",
          name: "Ada",
          labels: [{ name: "VIP" }, { name: "Beta" }],
          newsletters: [{ id: "n1" }],
          subscribed: true,
        },
      ],
    });
    assert.throws(() => build({ resource: "member", operation: "create" }), /needs "email"/);
    const list = build({
      resource: "member",
      operation: "getAll",
      listOptions: { filter: "status:paid" },
    });
    assert.equal(list.call.query?.filter, "status:paid");
    assert.equal(
      build({ resource: "member", operation: "update", itemId: "m1", name: "N" }).call.path,
      "/members/m1/",
    );
    assert.equal(
      build({ resource: "member", operation: "delete", itemId: "m1" }).call.method,
      "DELETE",
    );
  });

  it("gets users, the site, and the settings", () => {
    assert.equal(
      build({ resource: "user", operation: "get", itemId: "u1" }).call.path,
      "/users/u1/",
    );
    assert.equal(
      build({ resource: "user", operation: "get", identifyBy: "slug", slug: "ada" }).call.path,
      "/users/slug/ada/",
    );
    assert.equal(build({ resource: "site", operation: "get" }).call.path, "/site/");
    const settings = build({ source: "contentApi", resource: "settings", operation: "get" });
    assert.equal(settings.call.path, "/settings/");
    assert.equal(settings.key, "settings");
  });

  it("reads content with authors, tags, and formats", () => {
    const { call, list } = build({
      source: "contentApi",
      resource: "post",
      operation: "getAll",
      getOptions: { include: "tags", formats: ["plaintext"] },
      listOptions: { filter: "featured:true" },
    });
    assert.equal(list, true);
    assert.equal(call.path, "/posts/");
    assert.equal(call.query?.include, "tags");
    assert.deepEqual(call.query?.formats, ["plaintext"]);
  });

  it("makes and changes webhooks", () => {
    const create = build({
      resource: "webhook",
      operation: "create",
      webhookEvent: "post.published",
      targetUrl: "https://example.com/hook",
      name: "Hook",
      webhookFields: { secret: "s3", apiVersion: "v5" },
    });
    assert.deepEqual(create.call.body, {
      webhooks: [
        {
          event: "post.published",
          target_url: "https://example.com/hook",
          name: "Hook",
          secret: "s3",
          api_version: "v5",
        },
      ],
    });
    assert.throws(
      () => build({ resource: "webhook", operation: "create" }),
      /needs "webhookEvent"/,
    );
    const update = build({
      resource: "webhook",
      operation: "update",
      itemId: "w1",
      targetUrl: "https://example.com/new",
      webhookFields: { secret: "new-secret" },
    });
    assert.equal(update.call.method, "PUT");
    assert.deepEqual(update.call.body, {
      webhooks: [{ target_url: "https://example.com/new", secret: "new-secret" }],
    });
    assert.equal(
      build({ resource: "webhook", operation: "delete", itemId: "w1" }).call.path,
      "/webhooks/w1/",
    );
  });

  it("describes an image upload", () => {
    const request = build({
      resource: "image",
      operation: "upload",
      imageSource: "url",
      imageUrl: "https://example.com/a.png",
      fileName: "a.png",
    });
    assert.equal(request.call.path, "/images/upload/");
    assert.deepEqual(request.upload, {
      source: "url",
      property: "data",
      url: "https://example.com/a.png",
      fileName: "a.png",
    });
  });

  it("splits comma lists", () => {
    assert.deepEqual(csv(" a, ,b "), ["a", "b"]);
    assert.deepEqual(csv(undefined), []);
  });
});

describe("ghost node", () => {
  it("unwraps one item, many items, and an empty answer", () => {
    assert.deepEqual(unwrap({ posts: [{ id: "1" }] }, "posts"), { id: "1" });
    assert.deepEqual(unwrap({ site: { title: "T" } }, "site"), { title: "T" });
    assert.deepEqual(unwrap({}, "posts"), { success: true });
  });

  it("creates a post", async () => {
    const calls = mockFetch([{ body: { posts: [{ id: "p1", title: "Hello" }] } }]);
    const result = await run({ operation: "create", title: "Hello", content: "<p>x</p>" });
    assert.deepEqual((result as { data: unknown }).data, { id: "p1", title: "Hello" });
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(calls[0]?.url, `${SITE}/ghost/api/admin/posts/?source=html`);
  });

  it("gets updated_at before it updates", async () => {
    const calls = mockFetch([
      { body: { posts: [{ updated_at: "2024-05-05T10:00:00.000Z" }] } },
      { body: { posts: [{ id: "p1", title: "New" }] } },
    ]);
    await run({ operation: "update", itemId: "p1", title: "New" });
    assert.equal(calls[0]?.init.method, "GET");
    assert.ok(calls[0]?.url.includes("fields=updated_at"));
    assert.equal(calls[1]?.init.method, "PUT");
    assert.deepEqual(JSON.parse(String(calls[1]?.init.body)), {
      posts: [{ title: "New", updated_at: "2024-05-05T10:00:00.000Z" }],
    });
  });

  it("returns success for a delete", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ operation: "delete", itemId: "p1" });
    assert.deepEqual((result as { data: unknown }).data, { success: true });
  });

  it("lists with Return All", async () => {
    const calls = mockFetch([
      { body: { members: [{ id: "1" }], meta: { pagination: { next: 2 } } } },
      { body: { members: [{ id: "2" }], meta: { pagination: { next: null } } } },
    ]);
    const result = await run({ resource: "member", operation: "getAll", returnAll: true });
    assert.equal((result as { data: unknown[] }).data.length, 2);
    assert.equal(calls.length, 2);
  });

  it("reads with the Content API and its credential", async () => {
    const calls = mockFetch([{ body: { settings: { title: "Blog" } } }]);
    const result = await run(
      { source: "contentApi", resource: "settings", operation: "get" },
      null,
      contentCredential,
    );
    assert.deepEqual((result as { data: unknown }).data, { title: "Blog" });
    assert.equal(calls[0]?.url, `${SITE}/ghost/api/content/settings/?key=content-key`);
  });

  it("refuses the wrong credential type", async () => {
    await assert.rejects(
      run({ source: "contentApi", resource: "post", operation: "getAll" }, null, adminCredential),
      /Content API credential/,
    );
    await assert.rejects(
      run({ operation: "get", itemId: "x" }, null, contentCredential),
      /Admin API credential/,
    );
  });

  it("uploads an image from binary data as multipart", async () => {
    const calls = mockFetch([
      { body: { images: [{ url: `${SITE}/content/images/a.png`, ref: "r1" }] } },
    ]);
    const input = {
      binary: {
        data: {
          data: Buffer.from("png-bytes").toString("base64"),
          mimeType: "image/png",
          fileName: "a.png",
        },
      },
    };
    const result = await run(
      { resource: "image", operation: "upload", purpose: "icon", ref: "r1" },
      input,
    );
    assert.deepEqual((result as { data: unknown }).data, {
      url: `${SITE}/content/images/a.png`,
      ref: "r1",
    });
    const body = calls[0]?.init.body;
    assert.ok(body instanceof FormData);
    assert.equal(body.get("purpose"), "icon");
    assert.equal(body.get("ref"), "r1");
    const file = body.get("file");
    assert.ok(file instanceof File);
    assert.equal(file.name, "a.png");
    assert.equal(file.type, "image/png");
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers["content-type"], undefined);
  });

  it("uploads an image from an address", async () => {
    const calls: Call[] = [];
    mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      if (calls.length === 1) {
        return new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
      }
      return new Response(JSON.stringify({ images: [{ url: "https://x/y.jpg" }] }));
    });
    await run({
      resource: "image",
      operation: "upload",
      imageSource: "url",
      imageUrl: "https://8.8.8.8/photos/y.jpg",
    });
    assert.equal(calls[0]?.url, "https://8.8.8.8/photos/y.jpg");
    const body = calls[1]?.init.body as FormData;
    const file = body.get("file") as File;
    assert.equal(file.name, "y.jpg");
    assert.equal(file.type, "image/jpeg");
    assert.equal(file.size, 3);
  });

  it("lists an action for each Admin operation, and each action is valid", () => {
    const actions = def("ghost.api").actions ?? [];
    assert.ok(actions.length >= 40);
    for (const action of actions) {
      assert.equal(ghostConfig.safeParse(action.config).success, true, action.label);
    }
  });

  it("exports the node, the trigger, and the credentials", () => {
    assert.deepEqual(nodes.map((node) => node.type).sort(), ["ghost.api", "trigger.ghost"]);
    assert.deepEqual(
      credentialTypes.map((type) => type.type),
      ["ghost.adminApi", "ghost.contentApi"],
    );
  });
});

describe("ghost credential", () => {
  it("tests the Admin API key against the tags", async () => {
    const calls = mockFetch([{ body: { tags: [] } }]);
    await ghostAdminCredential.test?.(adminCredential as never);
    assert.equal(calls[0]?.url, `${SITE}/ghost/api/admin/tags/?limit=1`);
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.match(headers.authorization ?? "", /^Ghost /);
  });

  it("tests the Content API key against the settings", async () => {
    const calls = mockFetch([{ body: { settings: {} } }]);
    await ghostContentCredential.test?.(contentCredential as never);
    assert.equal(calls[0]?.url, `${SITE}/ghost/api/content/settings/?key=content-key`);
  });

  it("fails with a bad key", async () => {
    mockFetch([{ status: 401, body: { errors: [{ message: "Unknown Admin API Key" }] } }]);
    await assert.rejects(
      ghostAdminCredential.test?.(adminCredential as never) ?? Promise.resolve(),
      /failed \(401\)/,
    );
  });

  it("marks the keys and the secret as secret", () => {
    assert.deepEqual(ghostAdminCredential.secretFields, ["apiKey", "webhookSecret"]);
    assert.deepEqual(ghostContentCredential.secretFields, ["key"]);
  });
});

describe("ghost trigger", () => {
  // Built at run time, so secret scanners do not flag a fake secret.
  const SECRET = `hook-${Buffer.from("ghost-test").toString("hex")}`;
  const NOW = 1_700_000_000_000;
  const body = JSON.stringify({ post: { current: { id: "p1", title: "Hi" }, previous: {} } });

  const signedHeader = (secret: string, payload: string, at: number) => ({
    "x-ghost-signature": `sha256=${ghostSignature(secret, payload, String(at))}, t=${at}`,
  });

  it("checks the signature: body plus timestamp, with the secret", () => {
    const expected = createHmac("sha256", SECRET).update(`${body}${NOW}`).digest("hex");
    assert.equal(ghostSignature(SECRET, body, String(NOW)), expected);
    const headers = signedHeader(SECRET, body, NOW);
    assert.equal(verifyGhostRequest(SECRET, { headers, rawBody: body }, NOW), true);
    // A header name in another case still works.
    assert.equal(
      verifyGhostRequest(
        SECRET,
        { headers: { "X-Ghost-Signature": headers["x-ghost-signature"] }, rawBody: body },
        NOW,
      ),
      true,
    );
  });

  it("refuses a bad secret, a changed body, an old timestamp, and a missing header", () => {
    const headers = signedHeader(SECRET, body, NOW);
    assert.equal(verifyGhostRequest("other", { headers, rawBody: body }, NOW), false);
    assert.equal(verifyGhostRequest(SECRET, { headers, rawBody: `${body} ` }, NOW), false);
    assert.equal(verifyGhostRequest(SECRET, { headers, rawBody: body }, NOW + 301_000), false);
    assert.equal(verifyGhostRequest(SECRET, { headers: {}, rawBody: body }, NOW), false);
    assert.equal(verifyGhostRequest(SECRET, { headers }, NOW), false);
    assert.equal(
      verifyGhostRequest(
        SECRET,
        { headers: { "x-ghost-signature": "sha256=abc" }, rawBody: body },
        NOW,
      ),
      false,
    );
  });

  it("puts the event in the address, and reads it back", () => {
    assert.equal(
      targetOf("https://z.test/hooks/abc", "post.added"),
      "https://z.test/hooks/abc?event=post.added",
    );
    assert.equal(eventOf({ event: "post.added" }), "post.added");
    assert.equal(eventOf({ event: ["tag.added", "x"] }), "tag.added");
    assert.equal(eventOf({}), undefined);
  });

  it("accepts the events in the config, and ignores the others", () => {
    const config = triggerConfig.parse({ events: ["post.published"] });
    assert.deepEqual(checkGhostEvent(config, "post.published", body), {
      verdict: "accept",
      input: { event: "post.published", data: JSON.parse(body) },
    });
    assert.deepEqual(checkGhostEvent(config, "post.added", body), { verdict: "ignore" });
    assert.deepEqual(checkGhostEvent(config, undefined, body), { verdict: "ignore" });
    assert.deepEqual(checkGhostEvent(config, "post.published", "not json"), { verdict: "ignore" });
  });

  const receive = async (
    headers: Record<string, string>,
    rawBody: string,
    data: Record<string, unknown> = { url: SITE, apiKey: KEY, webhookSecret: SECRET },
    query: Record<string, string> = { event: "post.published" },
  ) => {
    const trigger = def("trigger.ghost");
    return await trigger.webhook?.receive({
      config: { events: ["post.published"] },
      credential: { type: "ghost.adminApi", data },
      request: { method: "POST", headers, query, body: JSON.parse(rawBody), rawBody },
      url: "https://zerodot.test/hooks/abc",
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
      state: null,
      signal,
    } as never);
  };

  it("verifies a request when the secret is set", async () => {
    const now = Date.now();
    assert.equal((await receive(signedHeader(SECRET, body, now), body))?.verdict, "accept");
    assert.equal(
      (await receive({ "x-ghost-signature": "sha256=00, t=1" }, body))?.verdict,
      "forbidden",
    );
    assert.equal((await receive({}, body))?.verdict, "forbidden");
    // The event is not in the config.
    assert.equal(
      (await receive(signedHeader(SECRET, body, now), body, undefined, { event: "tag.added" }))
        ?.verdict,
      "ignore",
    );
  });

  it("refuses every request when no secret is set, and refuses another credential", async () => {
    assert.equal((await receive({}, body, { url: SITE, apiKey: KEY }))?.verdict, "forbidden");
    assert.equal(
      (await receive(signedHeader(SECRET, body, Date.now()), body, { url: SITE, apiKey: KEY }))
        ?.verdict,
      "forbidden",
    );
    const trigger = def("trigger.ghost");
    const verdict = await trigger.webhook?.receive({
      config: { events: ["post.published"] },
      credential: { type: "other", data: {} },
      request: { method: "POST", headers: {}, query: {}, body: {}, rawBody: "{}" },
    } as never);
    assert.equal(verdict?.verdict, "forbidden");
  });

  const context = {
    config: { events: ["post.published", "member.added"] },
    credential: {
      ...adminCredential,
      data: { ...adminCredential.data, webhookSecret: "s3" },
    },
    url: "https://zerodot.test/hooks/abc",
    workflow: { id: "w", name: "w" },
    node: { id: "n", name: "n" },
    state: null,
    signal,
  };

  it("makes one webhook for each event at activate, and removes them at deactivate", async () => {
    const trigger = def("trigger.ghost");
    const calls = mockFetch([
      { body: { webhooks: [{ id: "wh1" }] } },
      { body: { webhooks: [{ id: "wh2" }] } },
      { status: 204 },
      { status: 404, body: { errors: [{ message: "Not found" }] } },
    ]);
    const state = await trigger.webhook?.activate?.(context as never);
    assert.deepEqual(state, { webhookIds: ["wh1", "wh2"] });
    assert.equal(calls[0]?.init.method, "POST");
    assert.ok(calls[0]?.url.endsWith("/ghost/api/admin/webhooks/"));
    assert.deepEqual(JSON.parse(String(calls[0]?.init.body)), {
      webhooks: [
        {
          event: "post.published",
          target_url: "https://zerodot.test/hooks/abc?event=post.published",
          name: "zerodot post.published",
          secret: "s3",
        },
      ],
    });
    const second = JSON.parse(String(calls[1]?.init.body)) as { webhooks: { event: string }[] };
    assert.equal(second.webhooks[0]?.event, "member.added");
    await trigger.webhook?.deactivate?.({ ...context, state } as never);
    assert.equal(calls[2]?.init.method, "DELETE");
    assert.ok(calls[2]?.url.endsWith("/webhooks/wh1/"));
    // A webhook that is gone already is fine.
    assert.ok(calls[3]?.url.endsWith("/webhooks/wh2/"));
  });

  it("refuses to activate without a secret", async () => {
    const trigger = def("trigger.ghost");
    const calls = mockFetch([]);
    await assert.rejects(
      trigger.webhook?.activate?.({ ...context, credential: adminCredential } as never) ??
        Promise.resolve(),
      /webhookSecret/,
    );
    assert.equal(calls.length, 0);
  });

  it("removes the made webhooks when one call fails, and leaves a webhook made by hand", async () => {
    const trigger = def("trigger.ghost");
    const calls = mockFetch([
      { body: { webhooks: [{ id: "wh1" }] } },
      { status: 422, body: { errors: [{ message: "Bad" }] } },
      { status: 204 },
    ]);
    await assert.rejects(
      trigger.webhook?.activate?.(context as never) ?? Promise.resolve(),
      /failed \(422\)/,
    );
    assert.equal(calls[2]?.init.method, "DELETE");
    calls.length = 0;
    const manual = { ...context, config: { ...context.config, registerWebhook: false } };
    assert.equal(await trigger.webhook?.activate?.(manual as never), null);
    assert.equal(calls.length, 0);
  });
});

describe("ghost download", () => {
  const publicHost = async () => [{ address: "93.184.216.34" }];

  it("blocks private, loopback, link-local, metadata, and mapped addresses", () => {
    for (const address of [
      "10.0.0.1",
      "127.0.0.1",
      "172.16.0.1",
      "192.168.1.1",
      "169.254.169.254",
      "0.0.0.0",
      "::1",
      "fe80::1",
      "fc00::1",
      "::ffff:127.0.0.1",
      "::ffff:a9fe:a9fe",
    ]) {
      assert.equal(isBlockedAddress(address), true, address);
    }
    assert.equal(isBlockedAddress("8.8.8.8"), false);
    assert.equal(isBlockedAddress("2606:4700::1111"), false);
  });

  it("refuses a private host, a host that resolves to one, a bad scheme, and a login", async () => {
    await assert.rejects(downloadFile("http://169.254.169.254/x", signal, publicHost), /private/);
    await assert.rejects(downloadFile("http://[::1]/x", signal, publicHost), /private/);
    await assert.rejects(
      downloadFile("http://evil.test/x", signal, async () => [
        { address: "93.184.216.34" },
        { address: "10.0.0.5" },
      ]),
      /private/,
    );
    await assert.rejects(downloadFile("file:///etc/passwd", signal, publicHost), /https/);
    await assert.rejects(downloadFile("https://u:p@a.test/x", signal, publicHost), /user name/);
  });

  it("checks each redirect and stops after 5", async () => {
    mockFetch([{ status: 302, headers: { location: "http://127.0.0.1/secret" } }]);
    await assert.rejects(downloadFile("https://a.test/start", signal, publicHost), /private/);
    mock.restoreAll();
    mock.method(
      globalThis,
      "fetch",
      async () =>
        new Response(null, { status: 302, headers: { location: "https://a.test/again" } }),
    );
    await assert.rejects(
      downloadFile("https://a.test/start", signal, publicHost),
      /too many redirects/,
    );
  });

  it("stops at the size limit", async () => {
    mockFetch([{ body: "x".repeat(100) }]);
    await assert.rejects(downloadFile("https://a.test/big", signal, publicHost, 10), /too big/);
  });

  it("refuses a private image address in the node", async () => {
    mockFetch([]);
    await assert.rejects(
      run({
        resource: "image",
        operation: "upload",
        imageSource: "url",
        imageUrl: "http://169.254.169.254/latest/meta-data",
      }),
      /private/,
    );
  });
});
