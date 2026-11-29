// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import dns from "node:dns/promises";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { baseUrlOf, callStrapi, callStrapiList, StrapiError, strapiAccess, urlOf } from "./api";
import { strapiConfig } from "./config";
import { strapiApiTokenCredential, strapiPasswordCredential } from "./credential";
import { downloadFile, isBlockedAddress, MAX_REDIRECTS } from "./download";
import { credentialTypes, nodes } from "./index";
import { flattenAttributes, unwrap } from "./node";
import { buildRequest, flatten } from "./request";
import { checkStrapiEvent, EVENT_TYPES, sameSecret, triggerConfig } from "./trigger";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
type Cred = { type: string; data: Record<string, unknown> };
const TOKEN = "tok-123";
const credential: Cred = {
  type: "strapi.apiToken",
  data: { url: "https://cms.test/", apiToken: TOKEN },
};
const loginCredential: Cred = {
  type: "strapi.password",
  data: { url: "https://cms.test", identifier: "ada@example.com", password: "pw-1", version: "v4" },
};
const access = strapiAccess(credential);

const headersOf = (call: { init: RequestInit } | undefined): Record<string, string> =>
  (call?.init.headers ?? {}) as Record<string, string>;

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
  cred: Cred = credential,
  input: unknown = null,
) => {
  const definition = def("strapi.api");
  return await definition.run({
    config: definition.config.parse(config),
    input,
    credential: cred,
    signal: new AbortController().signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

const build = (config: Record<string, unknown>) =>
  buildRequest(strapiConfig.parse({ resource: "entry", contentType: "articles", ...config }));

afterEach(() => mock.restoreAll());

describe("strapi config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(strapiConfig.safeParse({ resource: "role", operation: "create" }).success, false);
    assert.equal(strapiConfig.safeParse({ resource: "role", operation: "getAll" }).success, true);
  });

  it("has a label and a hint for each option of each select", () => {
    const shape = strapiConfig.shape as Record<string, { meta(): unknown }>;
    const options: Record<string, readonly string[]> = {
      resource: ["entry", "singleType", "media", "user", "role", "auth"],
      operation: [
        "create",
        "get",
        "getAll",
        "update",
        "delete",
        "upload",
        "me",
        "count",
        "login",
        "register",
        "forgotPassword",
        "resetPassword",
        "changePassword",
        "sendEmailConfirmation",
      ],
      fileSource: ["binary", "url"],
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

describe("strapi request: entry", () => {
  it("creates with a data body", () => {
    const { call } = build({ operation: "create", dataJson: '{"title":"Hi"}' });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/articles");
    assert.deepEqual(call.body, { data: { title: "Hi" } });
  });

  it("needs a content type, an ID, and valid JSON", () => {
    assert.throws(
      () => buildRequest(strapiConfig.parse({ resource: "entry", operation: "getAll" })),
      /contentType/,
    );
    assert.throws(() => build({ operation: "get" }), /documentId/);
    assert.throws(() => build({ operation: "create", dataJson: "{nope" }), /not valid JSON/);
    assert.throws(() => build({ operation: "create", dataJson: "[1]" }), /JSON object/);
    assert.throws(() => build({ operation: "get", documentId: "a/../b" }), /not an ID/);
    assert.throws(() => build({ contentType: "../users", operation: "getAll" }), /not an ID/);
  });

  it("gets with populate, fields, locale, and status", () => {
    const { call } = build({
      operation: "get",
      documentId: "abc123",
      queryOptions: {
        populate: "author, cover",
        fields: "title,slug",
        locale: "fr",
        status: "draft",
      },
    });
    assert.equal(call.path, "/articles/abc123");
    assert.deepEqual(call.query, {
      "populate[0]": "author",
      "populate[1]": "cover",
      "fields[0]": "title",
      "fields[1]": "slug",
      locale: "fr",
      status: "draft",
    });
    const star = build({ operation: "get", documentId: "x", queryOptions: { populate: "*" } });
    assert.equal(star.call.query?.populate, "*");
    const deep = build({
      operation: "get",
      documentId: "x",
      queryOptions: { populate: '{"author":{"fields":["name"]}}' },
    });
    assert.equal(deep.call.query?.["populate[author][fields][0]"], "name");
  });

  it("lists with JSON filters, key and value filters, and sort", () => {
    const { call, list, pick } = build({
      operation: "getAll",
      listOptions: {
        filtersJson: '{"title":{"$contains":"news"},"id":{"$in":[1,2]}}',
        filterFields: { slug: "a", "author[name][$eq]": "Ada", "rating[$gt]": 3 },
        sort: "title:desc, createdAt",
        paginationMode: "offset",
        start: 10,
      },
    });
    assert.equal(pick, "data");
    assert.deepEqual(list, { paging: "offset", start: 10, pick: undefined });
    assert.deepEqual(call.query, {
      "filters[title][$contains]": "news",
      "filters[id][$in][0]": 1,
      "filters[id][$in][1]": 2,
      "filters[slug][$eq]": "a",
      "filters[author][name][$eq]": "Ada",
      "filters[rating][$gt]": 3,
      "sort[0]": "title:desc",
      "sort[1]": "createdAt",
      locale: undefined,
      status: undefined,
    });
    assert.throws(
      () => build({ operation: "getAll", listOptions: { filterFields: { "a&b=c": "x" } } }),
      /not a filter/,
    );
  });

  it("updates with PUT and deletes with a locale only", () => {
    const update = build({
      operation: "update",
      documentId: "d1",
      dataJson: '{"title":"New"}',
      queryOptions: { status: "draft" },
    });
    assert.equal(update.call.method, "PUT");
    assert.equal(update.call.path, "/articles/d1");
    assert.deepEqual(update.call.body, { data: { title: "New" } });
    const del = build({
      operation: "delete",
      documentId: "d1",
      queryOptions: { locale: "en", populate: "*" },
    });
    assert.equal(del.call.method, "DELETE");
    assert.deepEqual(del.call.query, { locale: "en" });
  });
});

describe("strapi request: single type", () => {
  it("gets, updates, and deletes", () => {
    const get = buildRequest(
      strapiConfig.parse({ resource: "singleType", operation: "get", singleType: "homepage" }),
    );
    assert.equal(get.call.path, "/homepage");
    const update = buildRequest(
      strapiConfig.parse({
        resource: "singleType",
        operation: "update",
        singleType: "homepage",
        dataJson: '{"title":"T"}',
      }),
    );
    assert.equal(update.call.method, "PUT");
    assert.deepEqual(update.call.body, { data: { title: "T" } });
    const del = buildRequest(
      strapiConfig.parse({ resource: "singleType", operation: "delete", singleType: "homepage" }),
    );
    assert.equal(del.call.method, "DELETE");
    assert.throws(
      () => buildRequest(strapiConfig.parse({ resource: "singleType", operation: "get" })),
      /singleType/,
    );
  });
});

describe("strapi request: media", () => {
  const media = (config: Record<string, unknown>) =>
    buildRequest(strapiConfig.parse({ resource: "media", ...config }));

  it("lists, gets, and deletes files", () => {
    const list = media({ operation: "getAll", listOptions: { sort: "name:asc" } });
    assert.equal(list.call.path, "/upload/files");
    assert.deepEqual(list.list, { paging: "top", start: undefined });
    assert.equal(media({ operation: "get", fileId: "7" }).call.path, "/upload/files/7");
    const del = media({ operation: "delete", fileId: "7" });
    assert.equal(del.call.method, "DELETE");
    assert.throws(() => media({ operation: "get" }), /fileId/);
  });

  it("updates the file info with a multipart body", () => {
    const { call } = media({
      operation: "update",
      fileId: "7",
      fileInfo: { name: "cat", alternativeText: "A cat", caption: "" },
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/upload");
    assert.deepEqual(call.query, { id: "7" });
    assert.deepEqual(call.form?.fields, { fileInfo: '{"name":"cat","alternativeText":"A cat"}' });
    assert.throws(() => media({ operation: "update", fileId: "7" }), /fileInfo/);
  });

  it("uploads from binary data or from a URL, with an optional link to an entry", () => {
    const binary = media({
      operation: "upload",
      uploadLink: { ref: "api::article.article", refId: "12", field: "cover" },
    });
    assert.deepEqual(binary.file, { source: "binary", property: "data" });
    assert.deepEqual(binary.call.form?.fields, {
      ref: "api::article.article",
      refId: "12",
      field: "cover",
    });
    const url = media({
      operation: "upload",
      fileSource: "url",
      fileUrl: "https://example.com/a.png",
    });
    assert.deepEqual(url.file, { source: "url", url: "https://example.com/a.png" });
    assert.throws(
      () => media({ operation: "upload", uploadLink: { ref: "api::article.article" } }),
      /refId/,
    );
    assert.throws(() => media({ operation: "upload", fileSource: "url" }), /fileUrl/);
  });
});

describe("strapi request: user, role, and auth", () => {
  const make = (resource: string, config: Record<string, unknown>) =>
    buildRequest(strapiConfig.parse({ resource, ...config }));

  it("handles users", () => {
    const create = make("user", {
      operation: "create",
      userFields: {
        username: "ada",
        email: " ada@example.com ",
        password: "pw",
        role: "2",
        confirmed: true,
        extraJson: '{"city":"London"}',
      },
    });
    assert.equal(create.call.path, "/users");
    assert.deepEqual(create.call.body, {
      city: "London",
      username: "ada",
      email: "ada@example.com",
      password: "pw",
      role: 2,
      confirmed: true,
    });
    assert.throws(() => make("user", { operation: "create" }), /username/);
    assert.equal(make("user", { operation: "get", userId: "5" }).call.path, "/users/5");
    const list = make("user", {
      operation: "getAll",
      userOptions: { populate: "role" },
      listOptions: { filtersJson: '{"blocked":false}' },
    });
    assert.deepEqual(list.list, { paging: "top", start: undefined });
    assert.equal(list.call.query?.["populate[0]"], "role");
    assert.equal(list.call.query?.["filters[blocked]"], false);
    const update = make("user", {
      operation: "update",
      userId: "5",
      userFields: { blocked: true },
    });
    assert.deepEqual(update.call.body, { blocked: true });
    assert.throws(() => make("user", { operation: "update", userId: "5" }), /field to change/);
    assert.equal(make("user", { operation: "delete", userId: "5" }).call.method, "DELETE");
    const me = make("user", { operation: "me", userJwt: " jwt " });
    assert.equal(me.call.auth, "user");
    assert.equal(me.call.userJwt, "jwt");
    assert.equal(make("user", { operation: "count" }).call.path, "/users/count");
  });

  it("handles roles", () => {
    const list = make("role", { operation: "getAll" });
    assert.equal(list.call.path, "/users-permissions/roles");
    assert.deepEqual(list.list, { paging: "none", pick: "roles" });
    const one = make("role", { operation: "get", roleId: "3" });
    assert.equal(one.call.path, "/users-permissions/roles/3");
    assert.equal(one.pick, "role");
  });

  it("handles the auth operations without a token, except change password", () => {
    const login = make("auth", { operation: "login", identifier: "ada", password: "pw" });
    assert.equal(login.call.path, "/auth/local");
    assert.equal(login.call.auth, "none");
    assert.deepEqual(login.call.body, { identifier: "ada", password: "pw" });
    const register = make("auth", {
      operation: "register",
      username: "ada",
      email: "a@b.c",
      password: "pw",
      registerExtraJson: '{"nickname":"A"}',
    });
    assert.equal(register.call.path, "/auth/local/register");
    assert.deepEqual(register.call.body, {
      nickname: "A",
      username: "ada",
      email: "a@b.c",
      password: "pw",
    });
    const forgot = make("auth", { operation: "forgotPassword", email: "a@b.c" });
    assert.equal(forgot.call.path, "/auth/forgot-password");
    const reset = make("auth", {
      operation: "resetPassword",
      code: "c1",
      password: "p",
      passwordConfirmation: "p",
    });
    assert.deepEqual(reset.call.body, { code: "c1", password: "p", passwordConfirmation: "p" });
    const change = make("auth", {
      operation: "changePassword",
      currentPassword: "o",
      password: "n",
      passwordConfirmation: "n",
    });
    assert.equal(change.call.path, "/auth/change-password");
    assert.equal(change.call.auth, "user");
    const confirm = make("auth", { operation: "sendEmailConfirmation", email: "a@b.c" });
    assert.equal(confirm.call.path, "/auth/send-email-confirmation");
    assert.throws(() => make("auth", { operation: "login", identifier: "a" }), /password/);
  });

  it("flattens nested values in the style of qs", () => {
    assert.deepEqual(flatten("filters", { a: { $in: ["x", "y"] }, b: true, c: null }), {
      "filters[a][$in][0]": "x",
      "filters[a][$in][1]": "y",
      "filters[b]": true,
    });
  });
});

describe("strapi api", () => {
  it("cleans the server address", () => {
    assert.equal(baseUrlOf("https://cms.test/"), "https://cms.test");
    assert.equal(baseUrlOf("https://cms.test/api/"), "https://cms.test");
    assert.equal(baseUrlOf("http://localhost:1337"), "http://localhost:1337");
    assert.equal(baseUrlOf("https://x.test/cms/api"), "https://x.test/cms");
    assert.throws(() => baseUrlOf("ftp://x.test"), /https/);
    assert.throws(() => baseUrlOf("https://u:p@x.test"), /user name/);
    assert.throws(() => baseUrlOf("nope"), /valid address/);
  });

  it("builds the address and uses publicationState for Strapi 4", () => {
    const call = {
      method: "GET",
      path: "/articles",
      query: { status: "draft", locale: "", sort: "x" },
    } as const;
    assert.equal(
      urlOf({ baseUrl: "https://cms.test", version: "v5" }, call).toString(),
      "https://cms.test/api/articles?status=draft&sort=x",
    );
    assert.equal(
      urlOf({ baseUrl: "https://cms.test", version: "v4" }, call).toString(),
      "https://cms.test/api/articles?sort=x&publicationState=preview",
    );
  });

  it("reads the credentials", () => {
    assert.equal(access.version, "v5");
    assert.equal(access.baseUrl, "https://cms.test");
    assert.equal(access.webhookHeader, "authorization");
    assert.equal(strapiAccess(loginCredential).version, "v4");
    assert.throws(() => strapiAccess(null), /needs a Strapi credential/);
    assert.throws(
      () => strapiAccess({ type: "strapi.apiToken", data: { url: "https://a.b" } }),
      /apiToken/,
    );
  });

  it("sends a Bearer token and a JSON body", async () => {
    const calls = mockFetch([{ body: { data: { id: 1 } } }]);
    await callStrapi(
      access,
      { method: "POST", path: "/articles", body: { data: { a: 1 } } },
      options,
    );
    const headers = headersOf(calls[0]);
    assert.equal(headers.authorization, `Bearer ${TOKEN}`);
    assert.equal(headers["content-type"], "application/json");
    assert.equal(calls[0]?.init.body, '{"data":{"a":1}}');
    assert.equal(calls[0]?.url, "https://cms.test/api/articles");
  });

  it("sends a multipart body with the file", async () => {
    const calls = mockFetch([{ body: [{ id: 1 }] }]);
    await callStrapi(
      access,
      {
        method: "POST",
        path: "/upload",
        form: {
          fields: { fileInfo: '{"name":"a"}' },
          file: { bytes: new Uint8Array([1, 2, 3]), fileName: "a.bin", mimeType: "image/png" },
        },
      },
      options,
    );
    const body = calls[0]?.init.body as FormData;
    assert.ok(body instanceof FormData);
    assert.equal(body.get("fileInfo"), '{"name":"a"}');
    const file = body.get("files") as File;
    assert.equal(file.name, "a.bin");
    assert.equal(file.type, "image/png");
    assert.equal(file.size, 3);
    const headers = headersOf(calls[0]);
    assert.equal(headers["content-type"], undefined);
  });

  it("gives an error with the message, a hint, and no token", async () => {
    mockFetch([
      {
        status: 403,
        body: {
          data: null,
          error: {
            status: 403,
            name: "ForbiddenError",
            message: "Forbidden",
            details: { reason: "no" },
          },
        },
      },
    ]);
    await assert.rejects(
      async () => await callStrapi(access, { method: "GET", path: "/articles" }, options),
      (error: unknown) => {
        assert.ok(error instanceof StrapiError);
        assert.equal(error.status, 403);
        assert.equal(error.code, "ForbiddenError");
        assert.match(error.message, /Forbidden/);
        assert.match(error.message, /permissions/);
        assert.match(error.message, /"reason":"no"/);
        assert.ok(!error.message.includes(TOKEN));
        return true;
      },
    );
  });

  it("reports a rate limit with the wait", async () => {
    mockFetch([{ status: 429, headers: { "retry-after": "12" } }]);
    await assert.rejects(
      async () => await callStrapi(access, { method: "GET", path: "/articles" }, options),
      (error: unknown) => {
        assert.ok(error instanceof StrapiError);
        assert.equal(error.retryAfter, 12);
        assert.match(error.message, /12 seconds/);
        return true;
      },
    );
  });

  it("logs in one time for each run, and sends the JWT", async () => {
    const login = strapiAccess(loginCredential);
    const runSignal = new AbortController().signal;
    const runOptions = { signal: runSignal, timeoutMs: 5_000 };
    const calls = mockFetch([{ body: { jwt: "jwt-1", user: {} } }, { body: [] }, { body: [] }]);
    await callStrapi(login, { method: "GET", path: "/articles" }, runOptions);
    await callStrapi(login, { method: "GET", path: "/pages" }, runOptions);
    assert.equal(calls.length, 3);
    assert.ok(calls[0]?.url.endsWith("/api/auth/local"));
    assert.equal(
      calls[0]?.init.body,
      JSON.stringify({ identifier: "ada@example.com", password: "pw-1" }),
    );
    assert.equal(headersOf(calls[0]).authorization, undefined);
    assert.equal(headersOf(calls[1]).authorization, "Bearer jwt-1");
    assert.equal(headersOf(calls[2]).authorization, "Bearer jwt-1");
  });

  it("needs a user JWT for a user call with an API token", async () => {
    await assert.rejects(
      async () =>
        await callStrapi(access, { method: "GET", path: "/users/me", auth: "user" }, options),
      /JWT of a user/,
    );
    const calls = mockFetch([{ body: { id: 1 } }]);
    await callStrapi(
      access,
      { method: "GET", path: "/users/me", auth: "user", userJwt: "u-jwt" },
      options,
    );
    assert.equal(headersOf(calls[0]).authorization, "Bearer u-jwt");
  });

  it("follows the pages until the page count", async () => {
    const calls = mockFetch([
      { body: { data: [{ id: 1 }, { id: 2 }], meta: { pagination: { pageCount: 2 } } } },
      { body: { data: [{ id: 3 }], meta: { pagination: { pageCount: 2 } } } },
    ]);
    const items = await callStrapiList(
      access,
      { method: "GET", path: "/articles", query: { sort: "id" } },
      { paging: "page" },
      null,
      options,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }, { id: 3 }]);
    assert.ok(calls[0]?.url.includes("pagination%5Bpage%5D=1"));
    assert.ok(calls[1]?.url.includes("pagination%5Bpage%5D=2"));
    assert.ok(calls[0]?.url.includes("pagination%5BpageSize%5D=100"));
  });

  it("cuts a list at the limit and uses a small page", async () => {
    const calls = mockFetch([
      { body: { data: [{ id: 1 }, { id: 2 }], meta: { pagination: { pageCount: 9 } } } },
    ]);
    const items = await callStrapiList(
      access,
      { method: "GET", path: "/articles" },
      { paging: "page" },
      2,
      options,
    );
    assert.equal(items.length, 2);
    assert.equal(calls.length, 1);
    assert.ok(calls[0]?.url.includes("pagination%5BpageSize%5D=2"));
  });

  it("pages with start and limit, and stops at a short page", async () => {
    const calls = mockFetch([
      { body: Array.from({ length: 100 }, (_, index) => ({ id: index })) },
      { body: [{ id: 100 }] },
    ]);
    const items = await callStrapiList(
      access,
      { method: "GET", path: "/users" },
      { paging: "offset", start: 5 },
      null,
      options,
    );
    assert.equal(items.length, 101);
    assert.ok(calls[0]?.url.includes("pagination%5Bstart%5D=5"));
    assert.ok(calls[1]?.url.includes("pagination%5Bstart%5D=105"));
  });

  it("stops when a route ignores the paging", async () => {
    const page = Array.from({ length: 100 }, (_, index) => ({ id: index }));
    const calls = mockFetch([{ body: page }, { body: page }, { body: page }]);
    const items = await callStrapiList(
      access,
      { method: "GET", path: "/users" },
      { paging: "offset" },
      null,
      options,
    );
    assert.equal(items.length, 100);
    assert.equal(calls.length, 2);
  });

  it("takes the items from a key and cuts a route without paging", async () => {
    mockFetch([{ body: { roles: [{ id: 1 }, { id: 2 }, { id: 3 }] } }]);
    const items = await callStrapiList(
      access,
      { method: "GET", path: "/users-permissions/roles" },
      { paging: "none", pick: "roles" },
      2,
      options,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }]);
  });
});

describe("strapi node", () => {
  it("creates an entry and gives the data", async () => {
    const calls = mockFetch([
      { body: { data: { id: 1, documentId: "d1", title: "Hi" }, meta: {} } },
    ]);
    const result = (await run({
      resource: "entry",
      operation: "create",
      contentType: "articles",
      dataJson: '{"title":"Hi"}',
    })) as { data: unknown };
    assert.deepEqual(result.data, { id: 1, documentId: "d1", title: "Hi" });
    assert.equal(calls[0]?.init.method, "POST");
  });

  it("moves attributes to the top for Strapi 4", async () => {
    mockFetch([
      { body: { jwt: "j" } },
      {
        body: {
          data: [{ id: 1, attributes: { title: "A" } }],
          meta: { pagination: { pageCount: 1 } },
        },
      },
    ]);
    const result = (await run(
      { resource: "entry", operation: "getAll", contentType: "articles" },
      loginCredential,
    )) as { data: unknown };
    assert.deepEqual(result.data, [{ id: 1, title: "A" }]);
    assert.deepEqual(flattenAttributes({ id: 1, attributes: { a: 1 } }), { id: 1, a: 1 });
    assert.deepEqual(flattenAttributes({ id: 1 }), { id: 1 });
  });

  it("keeps the attributes when simplify is off", async () => {
    mockFetch([{ body: { jwt: "j" } }, { body: { data: { id: 1, attributes: { title: "A" } } } }]);
    const result = (await run(
      {
        resource: "entry",
        operation: "get",
        contentType: "articles",
        documentId: "1",
        simplify: false,
      },
      loginCredential,
    )) as { data: unknown };
    assert.deepEqual(result.data, { id: 1, attributes: { title: "A" } });
  });

  it("says success for a delete, and gives a count", async () => {
    mockFetch([{ status: 204 }]);
    const deleted = (await run({
      resource: "entry",
      operation: "delete",
      contentType: "articles",
      documentId: "d1",
    })) as { data: unknown };
    assert.deepEqual(deleted.data, { success: true });
    mockFetch([{ body: 42 }]);
    const count = (await run({ resource: "user", operation: "count" })) as { data: unknown };
    assert.deepEqual(count.data, { count: 42 });
    assert.deepEqual(unwrap({ roles: [1] }, "roles"), [1]);
  });

  it("lists with a limit", async () => {
    mockFetch([
      { body: { data: [{ id: 1 }, { id: 2 }, { id: 3 }], meta: { pagination: { pageCount: 1 } } } },
    ]);
    const result = (await run({
      resource: "entry",
      operation: "getAll",
      contentType: "articles",
      limit: 2,
    })) as { data: unknown[] };
    assert.equal(result.data.length, 2);
  });

  it("uploads binary data from the input", async () => {
    const calls = mockFetch([{ body: [{ id: 9, name: "a.txt" }] }]);
    const result = (await run(
      { resource: "media", operation: "upload", fileInfo: { name: "A" } },
      credential,
      {
        binary: {
          data: {
            data: Buffer.from("hello").toString("base64"),
            mimeType: "text/plain",
            fileName: "a.txt",
          },
        },
      },
    )) as { data: unknown };
    assert.deepEqual(result.data, [{ id: 9, name: "a.txt" }]);
    const form = calls[0]?.init.body as FormData;
    const file = form.get("files") as File;
    assert.equal(file.name, "a.txt");
    assert.equal(await file.text(), "hello");
    assert.equal(form.get("fileInfo"), '{"name":"A"}');
  });

  it("uploads from a URL", async () => {
    mock.method(dns, "lookup", async () => [{ address: "93.184.216.34", family: 4 }]);
    const calls: Call[] = [];
    mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      if (calls.length === 1) {
        return new Response("PNGDATA", { status: 200, headers: { "content-type": "image/png" } });
      }
      return new Response(JSON.stringify([{ id: 1 }]), { status: 200 });
    });
    await run({
      resource: "media",
      operation: "upload",
      fileSource: "url",
      fileUrl: "https://files.test/a/cat%20pic.png?x=1",
    });
    assert.equal(calls[0]?.url, "https://files.test/a/cat%20pic.png?x=1");
    const form = calls[1]?.init.body as FormData;
    const file = form.get("files") as File;
    assert.equal(file.name, "cat pic.png");
    assert.equal(file.type, "image/png");
    await assert.rejects(
      async () =>
        await run({
          resource: "media",
          operation: "upload",
          fileSource: "url",
          fileUrl: "file:///etc/passwd",
        }),
      /https/,
    );
  });

  it("needs a Strapi credential", async () => {
    await assert.rejects(
      async () => await run({ resource: "user", operation: "count" }, { type: "other", data: {} }),
      /needs a Strapi credential/,
    );
  });

  it("exports the node, the trigger, and the credentials", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["trigger.strapi", "strapi.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["strapi.apiToken", "strapi.password"],
    );
    assert.deepEqual(def("strapi.api").credentialTypes, ["strapi.apiToken", "strapi.password"]);
  });
});

describe("strapi credential", () => {
  it("tests an API token with a cheap call", async () => {
    const calls = mockFetch([{ body: 3 }]);
    await strapiApiTokenCredential.test?.(credential as never);
    assert.ok(calls[0]?.url.endsWith("/api/users/count"));
  });

  it("accepts a 403 for a token that cannot read users, and fails for a 401", async () => {
    mockFetch([{ status: 403, body: { error: { message: "Forbidden" } } }]);
    await strapiApiTokenCredential.test?.(credential as never);
    mockFetch([{ status: 401, body: { error: { message: "Invalid token" } } }]);
    await assert.rejects(
      async () => await strapiApiTokenCredential.test?.(credential as never),
      /401/,
    );
  });

  it("tests a login and reads the current user", async () => {
    const calls = mockFetch([{ body: { jwt: "j" } }, { body: { id: 1 } }]);
    await strapiPasswordCredential.test?.(loginCredential as never);
    assert.ok(calls[0]?.url.endsWith("/api/auth/local"));
    assert.ok(calls[1]?.url.endsWith("/api/users/me"));
    mockFetch([{ status: 400, body: { error: { message: "Invalid identifier or password" } } }]);
    await assert.rejects(
      async () => await strapiPasswordCredential.test?.(loginCredential as never),
      /Invalid identifier or password/,
    );
  });

  it("marks the secrets", () => {
    assert.deepEqual(strapiApiTokenCredential.secretFields, ["apiToken", "webhookSecret"]);
    assert.deepEqual(strapiPasswordCredential.secretFields, ["password", "webhookSecret"]);
  });
});

describe("strapi trigger", () => {
  const body = JSON.stringify({
    event: "entry.create",
    createdAt: "2026-01-01T00:00:00.000Z",
    model: "article",
    uid: "api::article.article",
    entry: { id: 1, documentId: "d1", title: "Hi" },
  });
  const withSecret = (extra: Record<string, unknown> = {}): Cred => ({
    type: "strapi.apiToken",
    data: { ...credential.data, webhookSecret: "Bearer hook-secret", ...extra },
  });
  const receive = async (
    headers: Record<string, string>,
    rawBody: string,
    cred: Cred = withSecret(),
    config: Record<string, unknown> = {},
  ) =>
    await def("trigger.strapi").webhook?.receive({
      config,
      credential: cred,
      url: "https://zerodot.test/hooks/abc",
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
      state: null,
      signal,
      request: { method: "POST", headers, query: {}, body: JSON.parse(rawBody), rawBody },
    } as never);

  it("compares secrets in constant time", () => {
    assert.equal(sameSecret("abc", "abc"), true);
    assert.equal(sameSecret("abc", "abd"), false);
    assert.equal(sameSecret("abc", "abcd"), false);
    assert.equal(sameSecret(undefined, "abc"), false);
  });

  it("accepts a request with the right header, in any header case", async () => {
    const verdict = await receive({ Authorization: "Bearer hook-secret" }, body);
    assert.equal(verdict?.verdict, "accept");
    assert.deepEqual((verdict as { input: unknown }).input, {
      event: "entry.create",
      createdAt: "2026-01-01T00:00:00.000Z",
      model: "article",
      uid: "api::article.article",
      data: { id: 1, documentId: "d1", title: "Hi" },
      workflow: null,
      isPublished: null,
    });
  });

  it("uses the header name of the credential", async () => {
    const cred = withSecret({ webhookHeader: "X-Hook-Key", webhookSecret: "k1" });
    assert.equal((await receive({ "x-hook-key": "k1" }, body, cred))?.verdict, "accept");
    assert.equal(
      (await receive({ authorization: "Bearer hook-secret" }, body, cred))?.verdict,
      "forbidden",
    );
  });

  it("refuses a wrong or a missing header, and a missing secret", async () => {
    assert.equal((await receive({ authorization: "Bearer other" }, body))?.verdict, "forbidden");
    assert.equal((await receive({}, body))?.verdict, "forbidden");
    assert.equal((await receive({ authorization: "x" }, body, credential))?.verdict, "forbidden");
    assert.equal(
      (await receive({ authorization: "x" }, body, { type: "other", data: {} }))?.verdict,
      "forbidden",
    );
  });

  it("accepts the events that the config lists", () => {
    const only = (events: string[], contentTypes = "") =>
      checkStrapiEvent(triggerConfig.parse({ events, contentTypes }), body).verdict;
    assert.equal(only(["entry.create"]), "accept");
    assert.equal(only(["entry.update"]), "ignore");
    assert.equal(only(["*"]), "accept");
    assert.equal(only(["entry.create"], "article"), "accept");
    assert.equal(only(["entry.create"], "api::article.article, page"), "accept");
    assert.equal(only(["entry.create"], "page"), "ignore");
    assert.equal(checkStrapiEvent(triggerConfig.parse({}), "nope").verdict, "ignore");
    assert.equal(checkStrapiEvent(triggerConfig.parse({}), "[]").verdict, "ignore");
  });

  it("gives the file, the review stage, and the release data", () => {
    const config = triggerConfig.parse({ events: ["*"] });
    const media = checkStrapiEvent(
      config,
      JSON.stringify({ event: "media.create", createdAt: "t", media: { id: 2 } }),
    );
    assert.deepEqual((media as { input: { data: unknown } }).input.data, { id: 2 });
    const stage = checkStrapiEvent(
      config,
      JSON.stringify({
        event: "review-workflows.updateEntryStage",
        model: "article",
        uid: "api::article.article",
        entity: { id: 4 },
        workflow: { id: 1, stages: { from: { id: 1 }, to: { id: 2 } } },
      }),
    );
    const stageInput = (stage as { input: { data: unknown; workflow: unknown } }).input;
    assert.deepEqual(stageInput.data, { id: 4 });
    assert.ok(stageInput.workflow);
    const release = checkStrapiEvent(
      config,
      JSON.stringify({ event: "releases.publish", isPublished: true, release: { id: 1 } }),
    );
    const releaseInput = (release as { input: { data: unknown; isPublished: unknown } }).input;
    assert.deepEqual(releaseInput.data, { id: 1 });
    assert.equal(releaseInput.isPublished, true);
    const fromHeader = checkStrapiEvent(config, JSON.stringify({ entry: {} }), "entry.delete");
    assert.equal(fromHeader.verdict, "accept");
  });

  it("has no webhook registration", () => {
    const webhook = def("trigger.strapi").webhook;
    assert.equal(webhook?.activate, undefined);
    assert.equal(webhook?.deactivate, undefined);
  });
});

describe("strapi upload routes", () => {
  it("reads the top-level start and limit for users and files", async () => {
    const calls = mockFetch([
      { body: Array.from({ length: 100 }, (_, index) => ({ id: index })) },
      { body: [{ id: 100 }] },
    ]);
    const items = await callStrapiList(
      access,
      { method: "GET", path: "/users" },
      { paging: "top", start: 5 },
      null,
      options,
    );
    assert.equal(items.length, 101);
    assert.ok(calls[0]?.url.includes("?start=5&limit=100") || calls[0]?.url.includes("start=5"));
    assert.ok(!calls[0]?.url.includes("pagination"));
    assert.ok(calls[1]?.url.includes("start=105"));
  });

  it("needs a numeric file ID and a numeric entry ID", () => {
    const media = (config: Record<string, unknown>) =>
      buildRequest(strapiConfig.parse({ resource: "media", ...config }));
    assert.throws(() => media({ operation: "get", fileId: "abc123" }), /numeric ID/);
    assert.throws(() => media({ operation: "delete", fileId: "7/../8" }), /numeric ID/);
    assert.throws(
      () =>
        media({
          operation: "upload",
          uploadLink: { ref: "api::a.a", refId: "docid", field: "cover" },
        }),
      /numeric ID/,
    );
  });
});

describe("strapi version status", () => {
  const call = (method: "GET" | "POST" | "PUT" | "DELETE") =>
    ({ method, path: "/articles", query: { status: "draft", locale: "en" } }) as const;
  it("sends publicationState only on a read in Strapi 4", () => {
    const v4 = { baseUrl: "https://cms.test", version: "v4" } as const;
    assert.ok(urlOf(v4, call("GET")).search.includes("publicationState=preview"));
    for (const method of ["POST", "PUT", "DELETE"] as const) {
      const url = urlOf(v4, call(method));
      assert.ok(!url.search.includes("publicationState"));
      assert.ok(!url.search.includes("status"));
      assert.ok(url.search.includes("locale=en"));
    }
    const v5 = { baseUrl: "https://cms.test", version: "v5" } as const;
    assert.ok(urlOf(v5, call("POST")).search.includes("status=draft"));
  });
});

describe("strapi download", () => {
  const publicHost = async () => [{ address: "93.184.216.34" }];

  it("blocks private, local, link-local, and metadata addresses", () => {
    for (const ip of [
      "127.0.0.1",
      "127.1.2.3",
      "10.0.0.5",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254",
      "0.0.0.0",
      "::1",
      "::",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:a9fe:a9fe",
      "[::1]",
    ]) {
      assert.equal(isBlockedAddress(ip), true, ip);
    }
    for (const ip of ["93.184.216.34", "8.8.8.8", "172.32.0.1", "2606:2800:220:1::1"]) {
      assert.equal(isBlockedAddress(ip), false, ip);
    }
  });

  it("refuses a literal private address and a host that resolves to one", async () => {
    mockFetch([]);
    await assert.rejects(
      async () => await downloadFile("http://169.254.169.254/latest", signal, publicHost),
      /private or local/,
    );
    await assert.rejects(
      async () => await downloadFile("http://[::1]:1337/x", signal, publicHost),
      /private or local/,
    );
    await assert.rejects(
      async () =>
        await downloadFile("http://evil.test/x", signal, async () => [
          { address: "93.184.216.34" },
          { address: "10.0.0.1" },
        ]),
      /private or local/,
    );
    await assert.rejects(
      async () => await downloadFile("file:///etc/passwd", signal, publicHost),
      /https/,
    );
  });

  it("follows a redirect by hand and checks each hop", async () => {
    const calls: Call[] = [];
    mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      if (calls.length === 1) {
        return new Response(null, { status: 302, headers: { location: "/final.png" } });
      }
      return new Response("OK", { headers: { "content-type": "image/png" } });
    });
    const result = await downloadFile("https://files.test/start", signal, publicHost);
    assert.equal(calls[0]?.init.redirect, "manual");
    assert.equal(result.url.pathname, "/final.png");
    assert.equal(new TextDecoder().decode(result.bytes), "OK");
    // A redirect to a private host is refused.
    mock.restoreAll();
    mock.method(
      globalThis,
      "fetch",
      async () =>
        new Response(null, { status: 302, headers: { location: "http://127.0.0.1:1337/admin" } }),
    );
    await assert.rejects(
      async () => await downloadFile("https://files.test/start", signal, publicHost),
      /private or local/,
    );
  });

  it("stops after too many redirects", async () => {
    let count = 0;
    mock.method(globalThis, "fetch", async () => {
      count += 1;
      return new Response(null, { status: 302, headers: { location: `/r${count}` } });
    });
    await assert.rejects(
      async () => await downloadFile("https://files.test/", signal, publicHost),
      /too many redirects/,
    );
    assert.equal(count, MAX_REDIRECTS + 1);
  });

  it("stops a body that is bigger than the limit while it reads", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(1024));
      },
    });
    mock.method(globalThis, "fetch", async () => new Response(stream));
    await assert.rejects(
      async () => await downloadFile("https://files.test/big", signal, publicHost, 4096),
      /too big/,
    );
    assert.ok(pulled < 20);
  });

  it("refuses a file that declares a size above the limit", async () => {
    mock.method(
      globalThis,
      "fetch",
      async () => new Response("x", { headers: { "content-length": "999999999" } }),
    );
    await assert.rejects(
      async () => await downloadFile("https://files.test/big", signal, publicHost, 100),
      /too big/,
    );
  });
});
