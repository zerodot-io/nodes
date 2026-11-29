// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  ContentfulError,
  callContentful,
  callContentfulList,
  callSync,
  contentfulAccess,
  urlOf,
} from "./api";
import { ALL_OPERATIONS, contentfulConfig, OPERATIONS_OF, RESOURCES, SYNC_TYPES } from "./config";
import { contentfulDeliveryCredential, contentfulManagementCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { unwrap } from "./node";
import { buildRequest, csv } from "./request";
import {
  canonicalRequest,
  checkContentfulEvent,
  clearSeenEvents,
  contentfulSignature,
  isDuplicateEvent,
  normalizedPath,
  pathOf,
  TOPIC_ACTIONS,
  TOPICS,
  topicMatches,
  triggerConfig,
  verifyContentfulRequest,
} from "./trigger";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { source: "management", token: "secret-token", region: "us" } as const;
const readAccess = { source: "delivery", token: "cda-token", region: "us" } as const;
type Cred = { type: string; data: Record<string, unknown> };
const deliveryCredential: Cred = {
  type: "contentful.deliveryApi",
  data: { spaceId: "sp1", deliveryToken: "cda-token", previewToken: "cpa-token" },
};
const managementCredential: Cred = {
  type: "contentful.managementApi",
  data: { accessToken: "secret-token", spaceId: "sp1" },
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

const run = async (config: Record<string, unknown>, input: unknown = null) => {
  const definition = def("contentful.api");
  const parsed = definition.config.parse({ spaceId: "sp1", ...config }) as { source: string };
  return await definition.run({
    config: parsed,
    input,
    credential: parsed.source === "management" ? managementCredential : deliveryCredential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

const build = (config: Record<string, unknown>) =>
  buildRequest(contentfulConfig.parse({ spaceId: "sp1", ...config }));
const cma = (config: Record<string, unknown>) => build({ source: "management", ...config });

const headersOf = (call: Call | undefined) => (call?.init.headers ?? {}) as Record<string, string>;

afterEach(() => mock.restoreAll());

describe("contentful config", () => {
  it("checks that the operation belongs to the resource and the API", () => {
    const parse = (config: Record<string, unknown>) => contentfulConfig.safeParse(config).success;
    assert.equal(parse({ resource: "entry", operation: "getAll" }), true);
    assert.equal(parse({ resource: "entry", operation: "create" }), false);
    assert.equal(parse({ source: "preview", resource: "entry", operation: "delete" }), false);
    assert.equal(parse({ source: "management", resource: "entry", operation: "create" }), true);
    assert.equal(parse({ source: "management", resource: "sync", operation: "initial" }), false);
    assert.equal(parse({ source: "delivery", resource: "webhook", operation: "get" }), false);
    assert.equal(parse({ source: "delivery", resource: "sync", operation: "initial" }), true);
  });

  it("has a label and a hint for each option of each select", () => {
    const shape = contentfulConfig.shape as Record<string, { meta(): unknown }>;
    const options: Record<string, readonly string[]> = {
      source: ["delivery", "preview", "management"],
      resource: RESOURCES,
      operation: ALL_OPERATIONS,
      syncType: SYNC_TYPES,
      tagVisibility: ["public", "private"],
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

  it("uses each operation of the table in the operation list", () => {
    for (const source of ["delivery", "preview", "management"] as const) {
      for (const operations of Object.values(OPERATIONS_OF[source])) {
        for (const operation of operations ?? []) {
          assert.ok((ALL_OPERATIONS as readonly string[]).includes(operation), operation);
        }
      }
    }
  });

  it("has a label and a hint for each trigger topic", () => {
    const meta = (triggerConfig.shape.topics.meta() ?? {}) as {
      labels?: Record<string, string>;
      hints?: Record<string, string>;
    };
    for (const topic of TOPICS) {
      assert.ok(meta.labels?.[topic], `${topic} label`);
      assert.ok(meta.hints?.[topic], `${topic} hint`);
    }
    assert.ok(TOPICS.includes("Entry.publish"));
    assert.ok(TOPICS.includes("Asset.auto_save"));
    assert.ok(TOPICS.includes("ContentType.unpublish"));
    assert.ok(TOPICS.includes("*.*"));
    assert.equal(Object.keys(TOPIC_ACTIONS).includes("Entry"), true);
  });
});

describe("contentful request: delivery and preview", () => {
  it("gets an entry with locale and include", () => {
    const { call } = build({
      operation: "get",
      entryId: "e1",
      locale: " de-DE ",
      include: 2,
    });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/spaces/sp1/environments/master/entries/e1");
    assert.deepEqual(call.query, { locale: "de-DE", include: 2 });
  });

  it("lists entries with the query parameters", () => {
    const { call, list } = build({
      environmentId: "staging",
      entryFilters: {
        contentType: "blogPost",
        select: "sys.id, fields.title",
        include: 3,
        locale: "*",
        order: "-sys.createdAt, fields.title",
        linksToEntry: "e9",
        linksToAsset: "a9",
        query: "hello",
        skip: 10,
        searchParams: { "fields.slug[match]": "intro", "sys.createdAt[gte]": "2026-01-01" },
      },
    });
    assert.equal(list, true);
    assert.equal(call.path, "/spaces/sp1/environments/staging/entries");
    assert.deepEqual(call.query, {
      "fields.slug[match]": "intro",
      "sys.createdAt[gte]": "2026-01-01",
      content_type: "blogPost",
      select: "sys.id,fields.title",
      include: 3,
      locale: "*",
      order: "-sys.createdAt,fields.title",
      links_to_entry: "e9",
      links_to_asset: "a9",
      query: "hello",
      skip: 10,
    });
  });

  it("refuses a bad name of a search parameter and a bad ID", () => {
    assert.throws(
      () => build({ entryFilters: { searchParams: { "a&b=c": "x" } } }),
      /not a name of a search parameter/,
    );
    assert.throws(() => build({ operation: "get", entryId: "../spaces" }), /not an ID/);
    assert.throws(() => build({ operation: "get", entryId: ".." }), /not an ID/);
    assert.throws(() => build({ operation: "get" }), /"entryId"/);
    assert.throws(
      () => buildRequest(contentfulConfig.parse({ operation: "get", entryId: "e1" })),
      /spaceId/,
    );
  });

  it("builds assets, content types, locales, tags, and the space", () => {
    const assets = build({
      resource: "asset",
      assetFilters: { mimetypeGroup: "image", locale: "en-US", select: "sys.id" },
    });
    assert.equal(assets.call.path, "/spaces/sp1/environments/master/assets");
    assert.equal(assets.call.query?.mimetype_group, "image");
    assert.equal(
      build({ resource: "asset", operation: "get", assetId: "a1" }).call.path.endsWith(
        "/assets/a1",
      ),
      true,
    );
    assert.equal(
      build({ resource: "contentType", operation: "get", contentTypeId: "ct" }).call.path,
      "/spaces/sp1/environments/master/content_types/ct",
    );
    assert.equal(
      build({ resource: "contentType", listFilters: { order: "name" } }).call.query?.order,
      "name",
    );
    assert.equal(
      build({ resource: "locale" }).call.path,
      "/spaces/sp1/environments/master/locales",
    );
    assert.equal(
      build({ resource: "tag", operation: "get", tagId: "t1" }).call.path,
      "/spaces/sp1/environments/master/tags/t1",
    );
    assert.equal(build({ resource: "tag" }).list, true);
    assert.equal(build({ resource: "space", operation: "get" }).call.path, "/spaces/sp1");
  });

  it("builds the sync calls", () => {
    const first = build({
      resource: "sync",
      operation: "initial",
      syncType: "Entry",
      syncContentType: "post",
    });
    assert.equal(first.sync, true);
    assert.equal(first.call.path, "/spaces/sp1/environments/master/sync");
    assert.deepEqual(first.call.query, { initial: true, type: "Entry", content_type: "post" });
    const all = build({ resource: "sync", operation: "initial" });
    assert.deepEqual(all.call.query, { initial: true, type: undefined, content_type: undefined });
    const next = build({ resource: "sync", operation: "next", syncToken: "tok" });
    assert.deepEqual(next.call.query, { sync_token: "tok" });
    assert.throws(() => build({ resource: "sync", operation: "next" }), /syncToken/);
  });
});

describe("contentful request: management entry", () => {
  it("creates an entry with the content type header", () => {
    const { call } = cma({
      operation: "create",
      contentTypeId: "blogPost",
      fieldsJson: '{"title":{"en-US":"Hello"}}',
      tagIds: "t1, t2",
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/spaces/sp1/environments/master/entries");
    assert.equal(call.headers?.["X-Contentful-Content-Type"], "blogPost");
    assert.deepEqual(call.body, {
      fields: { title: { "en-US": "Hello" } },
      metadata: {
        tags: [
          { sys: { type: "Link", linkType: "Tag", id: "t1" } },
          { sys: { type: "Link", linkType: "Tag", id: "t2" } },
        ],
      },
    });
  });

  it("uses PUT when the entry ID is set, and checks the JSON", () => {
    const { call } = cma({ operation: "create", contentTypeId: "ct", entryId: "mine" });
    assert.equal(call.method, "PUT");
    assert.ok(call.path.endsWith("/entries/mine"));
    assert.deepEqual(call.body, { fields: {} });
    assert.throws(() => cma({ operation: "create" }), /contentTypeId/);
    assert.throws(
      () => cma({ operation: "create", contentTypeId: "ct", fieldsJson: "{bad" }),
      /not valid JSON/,
    );
    assert.throws(
      () => cma({ operation: "create", contentTypeId: "ct", fieldsJson: "[]" }),
      /must be a JSON object/,
    );
  });

  it("updates with a version, or asks the node to get the version", () => {
    const withVersion = cma({
      operation: "update",
      entryId: "e1",
      fieldsJson: '{"title":{"en-US":"New"}}',
      version: 7,
    });
    assert.equal(withVersion.call.method, "PUT");
    assert.equal(withVersion.call.headers?.["X-Contentful-Version"], "7");
    assert.equal(withVersion.versionPath, undefined);
    const without = cma({ operation: "update", entryId: "e1", fieldsJson: "{}" });
    assert.equal(without.versionPath, "/spaces/sp1/environments/master/entries/e1");
    assert.equal(without.call.headers?.["X-Contentful-Version"], undefined);
    assert.throws(() => cma({ operation: "update", entryId: "e1" }), /"fieldsJson"/);
  });

  it("builds publish, unpublish, archive, unarchive, and delete", () => {
    const routes: Record<string, [string, string]> = {
      publish: ["PUT", "published"],
      unpublish: ["DELETE", "published"],
      archive: ["PUT", "archived"],
      unarchive: ["DELETE", "archived"],
    };
    for (const [operation, [method, suffix]] of Object.entries(routes)) {
      const request = cma({ operation, entryId: "e1", version: 3 });
      assert.equal(request.call.method, method, operation);
      assert.equal(request.call.path, `/spaces/sp1/environments/master/entries/e1/${suffix}`);
      assert.equal(request.call.headers?.["X-Contentful-Version"], "3");
    }
    const del = cma({ operation: "delete", entryId: "e1" });
    assert.equal(del.call.method, "DELETE");
    assert.equal(del.call.path.endsWith("/entries/e1"), true);
    assert.equal(del.versionPath, undefined);
  });
});

describe("contentful request: management other resources", () => {
  it("creates an asset from an upload, and from a URL", () => {
    const fromUpload = cma({
      resource: "asset",
      operation: "create",
      locale: "de-DE",
      assetFields: {
        title: "Photo",
        description: "A photo",
        fileName: "photo.png",
        contentType: "image/png",
        uploadId: "up1",
      },
    });
    assert.equal(fromUpload.call.method, "POST");
    assert.deepEqual(fromUpload.call.body, {
      fields: {
        title: { "de-DE": "Photo" },
        description: { "de-DE": "A photo" },
        file: {
          "de-DE": {
            fileName: "photo.png",
            contentType: "image/png",
            uploadFrom: { sys: { type: "Link", linkType: "Upload", id: "up1" } },
          },
        },
      },
    });
    const fromUrl = cma({
      resource: "asset",
      operation: "create",
      assetFields: { fileName: "a.png", contentType: "image/png", fileUrl: "https://x.test/a.png" },
    });
    const file =
      (fromUrl.call.body?.fields as { file: Record<string, unknown> } | undefined)?.file ?? {};
    assert.deepEqual(file["en-US"], {
      fileName: "a.png",
      contentType: "image/png",
      upload: "https://x.test/a.png",
    });
    assert.throws(
      () =>
        cma({
          resource: "asset",
          operation: "create",
          assetFields: {
            uploadId: "u",
            fileUrl: "https://x.test",
            fileName: "a",
            contentType: "b",
          },
        }),
      /not both/,
    );
    assert.throws(
      () =>
        cma({ resource: "asset", operation: "create", assetFields: { fileUrl: "https://x.test" } }),
      /"fileName"/,
    );
  });

  it("processes an asset file, and publishes an asset", () => {
    const process = cma({ resource: "asset", operation: "process", assetId: "a1", version: 2 });
    assert.equal(process.call.method, "PUT");
    assert.equal(
      process.call.path,
      "/spaces/sp1/environments/master/assets/a1/files/en-US/process",
    );
    assert.equal(process.call.headers?.["X-Contentful-Version"], "2");
    const publish = cma({ resource: "asset", operation: "publish", assetId: "a1" });
    assert.ok(publish.call.path.endsWith("/assets/a1/published"));
    assert.equal(publish.versionPath, "/spaces/sp1/environments/master/assets/a1");
  });

  it("makes an upload call to the upload host", () => {
    const request = cma({ resource: "upload", operation: "create", binaryPropertyName: " file " });
    assert.deepEqual(request.upload, { property: "file" });
    assert.equal(request.call.path, "/spaces/sp1/environments/master/uploads");
    assert.equal(request.call.upload, true);
    assert.equal(
      urlOf({ source: "management", region: "eu" }, request.call).href,
      "https://upload.eu.contentful.com/spaces/sp1/environments/master/uploads",
    );
  });

  it("builds content type operations", () => {
    const create = cma({
      resource: "contentType",
      operation: "create",
      name: "Blog Post",
      displayField: "title",
      contentTypeFields: '[{"id":"title","name":"Title","type":"Symbol"}]',
    });
    assert.equal(create.call.method, "POST");
    assert.deepEqual(create.call.body, {
      name: "Blog Post",
      displayField: "title",
      fields: [{ id: "title", name: "Title", type: "Symbol" }],
    });
    const withId = cma({
      resource: "contentType",
      operation: "create",
      name: "N",
      contentTypeId: "n",
    });
    assert.equal(withId.call.method, "PUT");
    assert.deepEqual(withId.call.body, { name: "N", fields: [] });
    const activate = cma({
      resource: "contentType",
      operation: "activate",
      contentTypeId: "n",
      version: 1,
    });
    assert.equal(activate.call.method, "PUT");
    assert.ok(activate.call.path.endsWith("/content_types/n/published"));
    const deactivate = cma({
      resource: "contentType",
      operation: "deactivate",
      contentTypeId: "n",
    });
    assert.equal(deactivate.call.method, "DELETE");
    assert.ok(deactivate.versionPath?.endsWith("/content_types/n"));
    const update = cma({
      resource: "contentType",
      operation: "update",
      contentTypeId: "n",
      name: "N",
      contentTypeFields: "[]",
    });
    assert.equal(update.call.method, "PUT");
    assert.ok(update.versionPath);
  });

  it("builds environment operations at the space level", () => {
    const create = cma({
      resource: "environment",
      operation: "create",
      environmentId: "staging",
      name: "Staging",
      sourceEnvironmentId: "master",
    });
    assert.equal(create.call.method, "PUT");
    assert.equal(create.call.path, "/spaces/sp1/environments/staging");
    assert.deepEqual(create.call.body, { name: "Staging" });
    assert.equal(create.call.headers?.["X-Contentful-Source-Environment"], "master");
    const list = cma({ resource: "environment", operation: "getAll" });
    assert.equal(list.call.path, "/spaces/sp1/environments");
    assert.equal(list.list, true);
    assert.equal(
      cma({ resource: "environment", operation: "delete", environmentId: "staging" }).call.method,
      "DELETE",
    );
  });

  it("builds locale operations", () => {
    const create = cma({
      resource: "locale",
      operation: "create",
      name: "German",
      code: "de-DE",
      localeFields: { fallbackCode: "en-US", contentDeliveryApi: true, optional: false },
    });
    assert.equal(create.call.method, "POST");
    assert.deepEqual(create.call.body, {
      name: "German",
      code: "de-DE",
      fallbackCode: "en-US",
      contentDeliveryApi: true,
      optional: false,
    });
    const update = cma({
      resource: "locale",
      operation: "update",
      localeId: "loc1",
      name: "German",
      code: "de-DE",
    });
    assert.equal(update.call.method, "PUT");
    assert.ok(update.versionPath?.endsWith("/locales/loc1"));
    assert.throws(() => cma({ resource: "locale", operation: "create", name: "x" }), /"code"/);
  });

  it("builds tag operations", () => {
    const create = cma({
      resource: "tag",
      operation: "create",
      tagId: "news",
      name: "News",
      tagVisibility: "private",
    });
    assert.equal(create.call.method, "PUT");
    assert.ok(create.call.path.endsWith("/tags/news"));
    assert.deepEqual(create.call.body, {
      name: "News",
      sys: { id: "news", visibility: "private" },
    });
    const byDefault = cma({ resource: "tag", operation: "create", tagId: "t", name: "T" });
    assert.deepEqual(byDefault.call.body, { name: "T", sys: { id: "t", visibility: "private" } });
    const update = cma({
      resource: "tag",
      operation: "update",
      tagId: "news",
      name: "News 2",
      tagVisibility: "public",
      version: 2,
    });
    assert.deepEqual(update.call.body, { name: "News 2", sys: { id: "news" } });
    const del = cma({ resource: "tag", operation: "delete", tagId: "news", version: 4 });
    assert.equal(del.call.method, "DELETE");
    assert.equal(del.call.headers?.["X-Contentful-Version"], "4");
  });

  it("builds webhook operations", () => {
    const create = cma({
      resource: "webhook",
      operation: "create",
      name: "Hook",
      webhookUrl: "https://x.test/hook",
      topics: "Entry.publish, Asset.*",
      webhookFields: {
        active: true,
        filters: '[{"equals":[{"doc":"sys.environment.sys.id"},"master"]}]',
        headers: { "X-Key": "v" },
        httpBasicUsername: "u",
      },
    });
    assert.equal(create.call.method, "POST");
    assert.equal(create.call.path, "/spaces/sp1/webhook_definitions");
    assert.deepEqual(create.call.body, {
      name: "Hook",
      url: "https://x.test/hook",
      topics: ["Entry.publish", "Asset.*"],
      active: true,
      filters: [{ equals: [{ doc: "sys.environment.sys.id" }, "master"] }],
      headers: [{ key: "X-Key", value: "v" }],
      httpBasicUsername: "u",
    });
    assert.throws(
      () =>
        cma({ resource: "webhook", operation: "create", name: "H", webhookUrl: "https://x.test" }),
      /"topics"/,
    );
    const update = cma({
      resource: "webhook",
      operation: "update",
      webhookId: "w1",
      name: "H",
      webhookUrl: "https://x.test",
      topics: "Entry.*",
    });
    assert.equal(update.call.method, "PUT");
    assert.equal(update.versionPath, "/spaces/sp1/webhook_definitions/w1");
    assert.equal(cma({ resource: "webhook", operation: "getAll" }).list, true);
  });

  it("builds space operations", () => {
    assert.equal(cma({ resource: "space", operation: "getAll", spaceId: "" }).call.path, "/spaces");
    assert.equal(cma({ resource: "space", operation: "get" }).call.path, "/spaces/sp1");
  });

  it("splits a text with commas", () => {
    assert.deepEqual(csv(" a, b ,,c"), ["a", "b", "c"]);
    assert.deepEqual(csv(undefined), []);
  });
});

describe("contentful api", () => {
  it("uses the host of the API and the region", () => {
    const host = (source: "delivery" | "preview" | "management", region: "us" | "eu") =>
      urlOf({ source, region }, { method: "GET", path: "/spaces/s" }).host;
    assert.equal(host("delivery", "us"), "cdn.contentful.com");
    assert.equal(host("delivery", "eu"), "cdn.eu.contentful.com");
    assert.equal(host("preview", "us"), "preview.contentful.com");
    assert.equal(host("preview", "eu"), "preview.eu.contentful.com");
    assert.equal(host("management", "us"), "api.contentful.com");
    assert.equal(host("management", "eu"), "api.eu.contentful.com");
  });

  it("drops empty values in the address", () => {
    const url = urlOf(readAccess, {
      method: "GET",
      path: "/x",
      query: { a: "1", empty: "", none: undefined, flag: false, n: 0 },
    });
    assert.equal(url.search, "?a=1&flag=false&n=0");
  });

  it("reads the right token for each API", () => {
    assert.equal(contentfulAccess(deliveryCredential, "delivery").token, "cda-token");
    assert.equal(contentfulAccess(deliveryCredential, "preview").token, "cpa-token");
    assert.equal(contentfulAccess(managementCredential, "management").token, "secret-token");
    assert.equal(
      contentfulAccess(
        { type: "contentful.deliveryApi", data: { deliveryToken: "t", region: "eu" } },
        "delivery",
      ).region,
      "eu",
    );
    assert.throws(
      () =>
        contentfulAccess(
          { type: "contentful.deliveryApi", data: { deliveryToken: "t" } },
          "preview",
        ),
      /previewToken/,
    );
    assert.throws(
      () => contentfulAccess(deliveryCredential, "management"),
      /management credential/,
    );
    assert.throws(() => contentfulAccess(managementCredential, "delivery"), /delivery credential/);
    assert.throws(() => contentfulAccess(null, "delivery"), /delivery credential/);
  });

  it("sends a Bearer token, a JSON body, and the management content type", async () => {
    const calls = mockFetch([{ body: { sys: { id: "e1" } } }]);
    await callContentful(
      access,
      {
        method: "POST",
        path: "/spaces/s/environments/master/entries",
        body: { fields: {} },
        headers: { "X-Contentful-Content-Type": "post" },
      },
      options,
    );
    const headers = headersOf(calls[0]);
    assert.equal(headers.authorization, "Bearer secret-token");
    assert.equal(headers["content-type"], "application/vnd.contentful.management.v1+json");
    assert.equal(headers["X-Contentful-Content-Type"], "post");
    assert.equal(calls[0]?.init.body, '{"fields":{}}');
    assert.ok(calls[0]?.url.startsWith("https://api.contentful.com/"));
  });

  it("sends the bytes of an upload as a binary body", async () => {
    const calls = mockFetch([{ body: { sys: { id: "up1" } } }]);
    await callContentful(
      access,
      {
        method: "POST",
        path: "/spaces/s/uploads",
        upload: true,
        bytes: new Uint8Array([1, 2, 3]),
      },
      options,
    );
    assert.equal(headersOf(calls[0])["content-type"], "application/octet-stream");
    assert.ok(calls[0]?.url.startsWith("https://upload.contentful.com/spaces/s/uploads"));
    assert.ok(calls[0]?.init.body instanceof Blob);
  });

  it("gives an error with the details, a hint, and no token", async () => {
    mockFetch([
      {
        status: 422,
        body: {
          sys: { type: "Error", id: "ValidationFailed" },
          message: "Validation error",
          details: {
            errors: [
              { name: "required", details: "The property is required", path: ["fields", "title"] },
            ],
          },
          requestId: "req1",
        },
      },
    ]);
    await assert.rejects(
      callContentful(access, { method: "PUT", path: "/spaces/s/entries/e" }, options),
      (error: unknown) => {
        assert.ok(error instanceof ContentfulError);
        assert.equal(error.status, 422);
        assert.equal(error.code, "ValidationFailed");
        assert.equal(error.requestId, "req1");
        assert.match(error.message, /Validation error/);
        assert.match(error.message, /required: The property is required \(fields\.title\)/);
        assert.match(error.message, /Error code ValidationFailed/);
        assert.match(error.message, /Request ID req1/);
        assert.doesNotMatch(error.message, /secret-token/);
        return true;
      },
    );
    mockFetch([{ status: 401, body: { sys: { id: "AccessTokenInvalid" } } }]);
    await assert.rejects(
      callContentful(access, { method: "GET", path: "/spaces" }, options),
      /did not accept the access token/,
    );
    mockFetch([{ status: 409, body: { sys: { id: "VersionMismatch" } } }]);
    await assert.rejects(
      callContentful(access, { method: "PUT", path: "/spaces/s/entries/e" }, options),
      /version is old/,
    );
  });

  it("reports a rate limit with the wait", async () => {
    mockFetch([{ status: 429, headers: { "x-contentful-ratelimit-reset": "3" } }]);
    await assert.rejects(
      callContentful(access, { method: "GET", path: "/spaces" }, options),
      (error: unknown) => {
        assert.ok(error instanceof ContentfulError);
        assert.equal(error.status, 429);
        assert.equal(error.retryAfter, 3);
        assert.match(error.message, /Try again in 3 seconds/);
        return true;
      },
    );
  });

  it("follows skip and limit until the total", async () => {
    const calls = mockFetch([
      { body: { total: 8, items: [{ n: 1 }, { n: 2 }] } },
      { body: { total: 8, items: [{ n: 3 }] } },
    ]);
    const items = await callContentfulList(
      readAccess,
      { method: "GET", path: "/spaces/s/environments/master/entries", query: { skip: 5 } },
      null,
      options,
    );
    assert.deepEqual(items, [{ n: 1 }, { n: 2 }, { n: 3 }]);
    assert.equal(calls.length, 2);
    assert.match(calls[0]?.url ?? "", /skip=5&limit=1000/);
    assert.match(calls[1]?.url ?? "", /skip=7&limit=1000/);
  });

  it("stops at the limit and asks for no more than needed", async () => {
    const calls = mockFetch([{ body: { total: 100, items: [{ n: 1 }, { n: 2 }, { n: 3 }] } }]);
    const items = await callContentfulList(readAccess, { method: "GET", path: "/x" }, 2, options);
    assert.equal(items.length, 2);
    assert.match(calls[0]?.url ?? "", /limit=2/);
  });

  it("follows the sync pages and gives the token", async () => {
    const calls = mockFetch([
      {
        body: {
          items: [{ sys: { type: "Entry" } }],
          nextPageUrl: "https://cdn.contentful.com/spaces/s/environments/master/sync?sync_token=p2",
        },
      },
      {
        body: {
          items: [{ sys: { type: "DeletedAsset" } }],
          nextSyncUrl:
            "https://cdn.contentful.com/spaces/s/environments/master/sync?sync_token=done",
        },
      },
    ]);
    const result = await callSync(
      readAccess,
      { method: "GET", path: "/spaces/s/environments/master/sync", query: { initial: true } },
      options,
    );
    assert.equal(result.items.length, 2);
    assert.equal(result.syncToken, "done");
    assert.equal(result.hasMore, false);
    assert.match(calls[0]?.url ?? "", /initial=true/);
    assert.match(calls[1]?.url ?? "", /sync_token=p2/);
    assert.doesNotMatch(calls[1]?.url ?? "", /initial/);
  });

  it("unwraps an empty answer", () => {
    assert.deepEqual(unwrap({}), { success: true });
    assert.deepEqual(unwrap({ sys: { id: "e" } }), { sys: { id: "e" } });
  });
});

describe("contentful node", () => {
  it("runs a get with the delivery token", async () => {
    const calls = mockFetch([{ body: { sys: { id: "e1" }, fields: {} } }]);
    const result = await run({ operation: "get", entryId: "e1" });
    assert.deepEqual(result, { port: "out", data: { sys: { id: "e1" }, fields: {} } });
    assert.equal(
      calls[0]?.url,
      "https://cdn.contentful.com/spaces/sp1/environments/master/entries/e1",
    );
    assert.equal(headersOf(calls[0]).authorization, "Bearer cda-token");
  });

  it("uses the preview host and token for the Preview API", async () => {
    const calls = mockFetch([{ body: { items: [], total: 0 } }]);
    await run({ source: "preview" });
    assert.ok(calls[0]?.url.startsWith("https://preview.contentful.com/"));
    assert.equal(headersOf(calls[0]).authorization, "Bearer cpa-token");
  });

  it("uses the space ID of the credential, and the node can override it", async () => {
    const calls = mockFetch([{ body: { sys: {} } }, { body: { sys: {} } }]);
    await run({ operation: "get", entryId: "e1", spaceId: "" });
    await run({ operation: "get", entryId: "e1", spaceId: "other" });
    assert.match(calls[0]?.url ?? "", /spaces\/sp1\//);
    assert.match(calls[1]?.url ?? "", /spaces\/other\//);
  });

  it("returns all items of a list", async () => {
    mockFetch([{ body: { total: 2, items: [{ a: 1 }, { a: 2 }] } }]);
    const result = await run({ returnAll: true });
    assert.deepEqual(result, { port: "out", data: [{ a: 1 }, { a: 2 }] });
  });

  it("gets the current version before an update when no version is set", async () => {
    const calls = mockFetch([
      { body: { sys: { id: "e1", version: 9 } } },
      { body: { sys: { id: "e1", version: 10 } } },
    ]);
    await run({
      source: "management",
      operation: "update",
      entryId: "e1",
      fieldsJson: '{"title":{"en-US":"x"}}',
    });
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(calls[1]?.init.method, "PUT");
    assert.equal(headersOf(calls[1])["X-Contentful-Version"], "9");
    assert.equal(
      headersOf(calls[1])["content-type"],
      "application/vnd.contentful.management.v1+json",
    );
  });

  it("does not get the version when it is set", async () => {
    const calls = mockFetch([{ body: { sys: { id: "e1" } } }]);
    await run({ source: "management", operation: "publish", entryId: "e1", version: 4 });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.init.method, "PUT");
    assert.equal(headersOf(calls[0])["X-Contentful-Version"], "4");
  });

  it("returns success for an answer without a body", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ source: "management", operation: "delete", entryId: "e1" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("uploads the bytes of a binary property", async () => {
    const calls = mockFetch([{ body: { sys: { id: "up1" } } }]);
    const input = {
      binary: {
        data: {
          data: Buffer.from("hello").toString("base64"),
          mimeType: "text/plain",
          fileName: "a.txt",
        },
      },
    };
    const result = await run(
      { source: "management", resource: "upload", operation: "create" },
      input,
    );
    assert.deepEqual(result, { port: "out", data: { sys: { id: "up1" } } });
    assert.equal(
      calls[0]?.url,
      "https://upload.contentful.com/spaces/sp1/environments/master/uploads",
    );
    const blob = calls[0]?.init.body as Blob;
    assert.equal(await blob.text(), "hello");
    await assert.rejects(
      run({ source: "management", resource: "upload", operation: "create" }, { binary: {} }),
    );
  });

  it("returns the sync items and the token", async () => {
    mockFetch([
      {
        body: {
          items: [{ sys: { type: "Entry" } }],
          nextSyncUrl: "https://cdn.contentful.com/x/sync?sync_token=t9",
        },
      },
    ]);
    const result = await run({ resource: "sync", operation: "initial" });
    assert.deepEqual(result, {
      port: "out",
      data: { items: [{ sys: { type: "Entry" } }], syncToken: "t9", hasMore: false },
    });
  });

  it("fails with the wrong credential type", async () => {
    const definition = def("contentful.api");
    await assert.rejects(
      (async () =>
        await definition.run({
          config: definition.config.parse({ spaceId: "sp1", operation: "get", entryId: "e1" }),
          input: null,
          credential: managementCredential,
          signal,
          scope: {},
          tables: null,
          sandbox: null,
        } as never))(),
      /delivery credential/,
    );
  });

  it("exports the node, the trigger, and the credentials", () => {
    assert.deepEqual(nodes.map((node) => node.type).sort(), [
      "contentful.api",
      "trigger.contentful",
    ]);
    assert.deepEqual(
      credentialTypes.map((type) => type.type),
      ["contentful.deliveryApi", "contentful.managementApi"],
    );
  });
});

describe("contentful credential", () => {
  it("tests the delivery token against the space", async () => {
    const calls = mockFetch([{ body: { sys: { id: "sp1" } } }]);
    await contentfulDeliveryCredential.test?.({
      type: "contentful.deliveryApi",
      data: { spaceId: "sp1", deliveryToken: "k", region: "eu" },
    } as never);
    assert.equal(calls[0]?.url, "https://cdn.eu.contentful.com/spaces/sp1");
    assert.equal(headersOf(calls[0]).authorization, "Bearer k");
  });

  it("tests the management token against the space, or the list of spaces", async () => {
    const calls = mockFetch([{ body: { sys: {} } }, { body: { items: [] } }]);
    await contentfulManagementCredential.test?.(managementCredential as never);
    await contentfulManagementCredential.test?.({
      type: "contentful.managementApi",
      data: { accessToken: "k" },
    } as never);
    assert.equal(calls[0]?.url, "https://api.contentful.com/spaces/sp1");
    assert.equal(calls[1]?.url, "https://api.contentful.com/spaces?limit=1");
  });

  it("fails with a bad token", async () => {
    mockFetch([{ status: 401, body: { sys: { id: "AccessTokenInvalid" } } }]);
    await assert.rejects(
      contentfulManagementCredential.test?.(managementCredential as never) ?? Promise.resolve(),
      /failed \(401\)/,
    );
  });

  it("marks the tokens and the signing secret as secret", () => {
    assert.deepEqual(contentfulDeliveryCredential.secretFields, ["deliveryToken", "previewToken"]);
    assert.deepEqual(contentfulManagementCredential.secretFields, [
      "accessToken",
      "webhookSigningSecret",
    ]);
  });
});

describe("contentful trigger", () => {
  // Built at run time, so secret scanners do not flag a fake secret.
  const SECRET = "s".repeat(64);
  const NOW = 1_700_000_000_000;
  const URL_OF_HOOK = "https://zerodot.test/hooks/abc";
  const body = JSON.stringify({
    sys: {
      type: "Entry",
      id: "e1",
      space: { sys: { id: "sp1" } },
      environment: { sys: { id: "master" } },
    },
    fields: { title: { "en-US": "Hello" } },
  });

  /** The headers of a signed request. The canonical string is built by hand here. */
  const signed = (secret: string, timestamp: number, payload: string, extra = {}) => {
    const headers: Record<string, string> = {
      "x-contentful-topic": "ContentManagement.Entry.publish",
      "x-contentful-timestamp": String(timestamp),
      "x-contentful-idempotency-key": "idem-1",
      "x-contentful-signed-headers": "x-contentful-timestamp,x-contentful-topic",
      ...extra,
    };
    const canonical = [
      "POST",
      "/hooks/abc",
      `x-contentful-timestamp:${headers["x-contentful-timestamp"]};x-contentful-topic:${headers["x-contentful-topic"]}`,
      payload,
    ].join("\n");
    headers["x-contentful-signature"] = createHmac("sha256", secret)
      .update(canonical)
      .digest("hex");
    return headers;
  };
  const request = (headers: Record<string, string>, rawBody: string | undefined = body) => ({
    method: "POST",
    path: "/hooks/abc",
    headers,
    rawBody,
  });

  beforeEach(() => clearSeenEvents());

  it("builds the canonical request and matches an independent HMAC", () => {
    const headers = signed(SECRET, NOW, body);
    const canonical = canonicalRequest(request(headers));
    assert.equal(
      canonical,
      `POST\n/hooks/abc\nx-contentful-timestamp:${NOW};x-contentful-topic:ContentManagement.Entry.publish\n${body}`,
    );
    assert.equal(
      contentfulSignature(SECRET, canonical ?? ""),
      createHmac("sha256", SECRET)
        .update(canonical ?? "")
        .digest("hex"),
    );
    assert.equal(headers["x-contentful-signature"], contentfulSignature(SECRET, canonical ?? ""));
  });

  it("checks the signature", () => {
    const headers = signed(SECRET, NOW, body);
    assert.equal(verifyContentfulRequest(SECRET, request(headers), NOW), true);
    // Another body, another secret, another path, and a missing body all fail.
    assert.equal(verifyContentfulRequest(SECRET, request(headers, `${body} `), NOW), false);
    assert.equal(verifyContentfulRequest("t".repeat(64), request(headers), NOW), false);
    assert.equal(
      verifyContentfulRequest(SECRET, { ...request(headers), path: "/hooks/other" }, NOW),
      false,
    );
    assert.equal(
      verifyContentfulRequest(SECRET, { ...request(headers), rawBody: undefined }, NOW),
      false,
    );
    assert.equal(
      verifyContentfulRequest(SECRET, { ...request(headers), method: "PUT" }, NOW),
      false,
    );
  });

  it("accepts any header case", () => {
    const headers = Object.fromEntries(
      Object.entries(signed(SECRET, NOW, body)).map(([key, value]) => [
        key.replace(
          /^x-contentful-(.)/,
          (_, letter: string) => `X-Contentful-${letter.toUpperCase()}`,
        ),
        value,
      ]),
    );
    assert.equal(verifyContentfulRequest(SECRET, request(headers), NOW), true);
  });

  it("rejects an old or a bad timestamp, and a missing or changed header", () => {
    const old = signed(SECRET, NOW - 30_000, body);
    assert.equal(verifyContentfulRequest(SECRET, request(old), NOW), false);
    const future = signed(SECRET, NOW + 60_000, body);
    assert.equal(verifyContentfulRequest(SECRET, request(future), NOW), false);
    const skewed = signed(SECRET, NOW + 2_000, body);
    assert.equal(verifyContentfulRequest(SECRET, request(skewed), NOW), true);
    const fresh = signed(SECRET, NOW - 29_000, body);
    assert.equal(verifyContentfulRequest(SECRET, request(fresh), NOW), true);
    const bad = signed(SECRET, NOW, body, { "x-contentful-timestamp": "abc" });
    assert.equal(verifyContentfulRequest(SECRET, request(bad), NOW), false);
    assert.equal(verifyContentfulRequest(SECRET, request({}), NOW), false);
    // A changed signed header changes the canonical request.
    const headers = signed(SECRET, NOW, body);
    headers["x-contentful-topic"] = "ContentManagement.Entry.delete";
    assert.equal(verifyContentfulRequest(SECRET, request(headers), NOW), false);
  });

  it("needs the timestamp in the signed headers", () => {
    const headers = signed(SECRET, NOW, body, {
      "x-contentful-signed-headers": "x-contentful-topic",
    });
    const canonical = [
      "POST",
      "/hooks/abc",
      `x-contentful-topic:${headers["x-contentful-topic"]}`,
      body,
    ].join("\n");
    headers["x-contentful-signature"] = contentfulSignature(SECRET, canonical);
    assert.equal(verifyContentfulRequest(SECRET, request(headers), NOW), false);
  });

  it("normalizes the path like the toolkit of Contentful", () => {
    assert.equal(normalizedPath("/hooks/abc"), "/hooks/abc");
    assert.equal(normalizedPath("/hooks/a b"), "/hooks/a%20b");
    assert.equal(normalizedPath("/hooks/abc?a=1&b=x y"), "/hooks/abc?a%253D1%2526b%253Dx%2520y");
  });

  it("trims header values and signs the headers in sorted order", () => {
    const headers: Record<string, string> = {
      "x-contentful-topic": "  ContentManagement.Entry.publish ",
      "x-contentful-timestamp": String(NOW),
      "x-contentful-signed-headers": "x-contentful-topic,x-contentful-timestamp",
    };
    const canonical = canonicalRequest({ method: "post", path: "/p", headers, rawBody: "b" });
    assert.equal(
      canonical,
      `POST\n/p\nx-contentful-timestamp:${NOW};x-contentful-topic:ContentManagement.Entry.publish\nb`,
    );
    headers["x-contentful-signature"] = contentfulSignature(SECRET, canonical ?? "");
    assert.equal(
      verifyContentfulRequest(SECRET, { method: "POST", path: "/p", headers, rawBody: "b" }, NOW),
      true,
    );
  });

  it("verifies a request with a query in the path", () => {
    const headers: Record<string, string> = {
      "x-contentful-timestamp": String(NOW),
      "x-contentful-signed-headers": "x-contentful-timestamp",
    };
    const canonical = `POST\n/hooks/abc?a%253D1\nx-contentful-timestamp:${NOW}\n${body}`;
    headers["x-contentful-signature"] = createHmac("sha256", SECRET)
      .update(canonical)
      .digest("hex");
    assert.equal(
      verifyContentfulRequest(
        SECRET,
        { method: "POST", path: "/hooks/abc?a=1", headers, rawBody: body },
        NOW,
      ),
      true,
    );
  });

  it("uses the path and the query of the address", () => {
    assert.equal(pathOf("https://zerodot.test/hooks/abc"), "/hooks/abc");
    assert.equal(pathOf("https://zerodot.test/hooks/abc?x=1"), "/hooks/abc?x=1");
  });

  it("matches topics with wildcards", () => {
    assert.equal(topicMatches(["Entry.publish"], "Entry.publish"), true);
    assert.equal(topicMatches(["Entry.publish"], "Entry.unpublish"), false);
    assert.equal(topicMatches(["Entry.*"], "Entry.delete"), true);
    assert.equal(topicMatches(["Task.*"], "task.create"), true);
    assert.equal(topicMatches(["task.CREATE"], "Task.create"), true);
    assert.equal(topicMatches(["Entry.*"], "Asset.delete"), false);
    assert.equal(topicMatches(["*.*"], "ContentType.save"), true);
    assert.equal(topicMatches(["*.publish"], "Asset.publish"), true);
  });

  it("accepts the events that the config lists", () => {
    const config = triggerConfig.parse({ topics: ["Entry.publish"] });
    const headers = signed(SECRET, NOW, body);
    const verdict = checkContentfulEvent(config, headers, body);
    assert.equal(verdict.verdict, "accept");
    assert.deepEqual(verdict.verdict === "accept" ? verdict.input : null, {
      topic: "Entry.publish",
      webhookName: null,
      idempotencyKey: "idem-1",
      spaceId: "sp1",
      environmentId: "master",
      data: JSON.parse(body),
    });
    const other = { ...headers, "x-contentful-topic": "ContentManagement.Asset.publish" };
    assert.deepEqual(checkContentfulEvent(config, other, body), { verdict: "ignore" });
    assert.deepEqual(checkContentfulEvent(config, headers, "not json"), { verdict: "ignore" });
    assert.deepEqual(checkContentfulEvent(config, headers, "[]"), { verdict: "ignore" });
    assert.deepEqual(checkContentfulEvent(config, {}, body), { verdict: "ignore" });
  });

  it("ignores another environment, and accepts all when it is empty", () => {
    const headers = signed(SECRET, NOW, body);
    const staging = triggerConfig.parse({ topics: ["*.*"], environmentId: "staging" });
    assert.deepEqual(checkContentfulEvent(staging, headers, body), { verdict: "ignore" });
    const any = triggerConfig.parse({ topics: ["*.*"], environmentId: "" });
    assert.equal(checkContentfulEvent(any, headers, body).verdict, "accept");
  });

  it("remembers a key for a while", () => {
    assert.equal(isDuplicateEvent("k1", NOW), false);
    assert.equal(isDuplicateEvent("k1", NOW + 1000), true);
    assert.equal(isDuplicateEvent("k1", NOW + 121_000), false);
  });

  const receive = async (
    headers: Record<string, string>,
    rawBody: string,
    data: Record<string, unknown> = { accessToken: "k", webhookSigningSecret: SECRET },
    config: Record<string, unknown> = { topics: ["Entry.publish"] },
  ) => {
    const trigger = def("trigger.contentful");
    return await trigger.webhook?.receive({
      config,
      credential: { type: "contentful.managementApi", data },
      request: { method: "POST", headers, query: {}, body: JSON.parse(rawBody), rawBody },
      url: URL_OF_HOOK,
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
      state: null,
      signal,
    } as never);
  };

  it("rejects a bad signature, a missing secret, and a replay", async () => {
    const good = signed(SECRET, Date.now(), body);
    assert.equal(
      (await receive({ ...good, "x-contentful-signature": "00" }, body))?.verdict,
      "forbidden",
    );
    assert.equal((await receive(good, body, { accessToken: "k" }))?.verdict, "forbidden");
    assert.equal((await receive(good, body, {}))?.verdict, "forbidden");
    assert.equal((await receive(good, body))?.verdict, "accept");
    assert.equal((await receive(good, body))?.verdict, "ignore");
    assert.equal(def("trigger.contentful").webhookTest, undefined);
  });

  const context = (config: Record<string, unknown>, data: Record<string, unknown>) => ({
    config,
    credential: { type: "contentful.managementApi", data },
    url: URL_OF_HOOK,
    workflow: { id: "w", name: "w" },
    node: { id: "n", name: "n" },
    state: null,
    signal,
  });

  it("sets the secret, makes the webhook, and removes it", async () => {
    const trigger = def("trigger.contentful");
    const calls = mockFetch([
      { body: {} },
      {
        body: {
          total: 2,
          items: [
            { sys: { id: "wh_old" }, url: URL_OF_HOOK },
            { sys: { id: "wh_x" }, url: "https://other.test" },
          ],
        },
      },
      { status: 204 },
      { body: { sys: { id: "wh_new" }, url: URL_OF_HOOK } },
      { status: 204 },
    ]);
    const ctx = context(
      { spaceId: "", topics: ["Entry.publish", "Asset.*"], environmentId: "master" },
      { accessToken: "k", spaceId: "sp1", webhookSigningSecret: SECRET },
    );
    const state = await trigger.webhook?.activate?.(ctx as never);
    assert.deepEqual(state, { spaceId: "sp1", webhookId: "wh_new" });
    assert.equal(calls[0]?.init.method, "PUT");
    assert.equal(
      calls[0]?.url,
      "https://api.contentful.com/spaces/sp1/webhook_settings/signing_secret",
    );
    assert.deepEqual(JSON.parse(String(calls[0]?.init.body)), { value: SECRET });
    assert.equal(calls[1]?.init.method, "GET");
    assert.equal(calls[2]?.init.method, "DELETE");
    assert.ok(calls[2]?.url.endsWith("/spaces/sp1/webhook_definitions/wh_old"));
    assert.equal(calls[3]?.init.method, "POST");
    assert.deepEqual(JSON.parse(String(calls[3]?.init.body)), {
      name: "zerodot",
      url: URL_OF_HOOK,
      topics: ["Entry.publish", "Asset.*"],
      filters: [{ equals: [{ doc: "sys.environment.sys.id" }, "master"] }],
    });
    await trigger.webhook?.deactivate?.({ ...ctx, state } as never);
    assert.equal(calls[4]?.init.method, "DELETE");
    assert.ok(calls[4]?.url.endsWith("/spaces/sp1/webhook_definitions/wh_new"));
  });

  it("makes no filter without an environment, and skips the secret when it is off", async () => {
    const trigger = def("trigger.contentful");
    const calls = mockFetch([{ body: { items: [], total: 0 } }, { body: { sys: { id: "wh_1" } } }]);
    const ctx = context(
      { spaceId: "sp2", topics: ["*.*"], environmentId: "", setSigningSecret: false },
      { accessToken: "k", webhookSigningSecret: SECRET },
    );
    await trigger.webhook?.activate?.(ctx as never);
    assert.equal(calls.length, 2);
    const sent = JSON.parse(String(calls[1]?.init.body)) as Record<string, unknown>;
    assert.equal(sent.filters, undefined);
    assert.ok(calls[1]?.url.includes("/spaces/sp2/"));
  });

  it("fails at activate without a secret, or with a secret of the wrong format", async () => {
    const trigger = def("trigger.contentful");
    mockFetch([]);
    await assert.rejects(
      trigger.webhook?.activate?.(
        context({ topics: ["*.*"] }, { accessToken: "k", spaceId: "sp1" }) as never,
      ) ?? Promise.resolve(),
      /webhookSigningSecret/,
    );
    await assert.rejects(
      trigger.webhook?.activate?.(
        context(
          { topics: ["*.*"] },
          { accessToken: "k", spaceId: "sp1", webhookSigningSecret: "short" },
        ) as never,
      ) ?? Promise.resolve(),
      /64 characters/,
    );
  });

  it("leaves a webhook that was made by hand", async () => {
    const trigger = def("trigger.contentful");
    const calls = mockFetch([]);
    const ctx = context(
      { spaceId: "sp1", topics: ["*.*"], registerWebhook: false },
      { accessToken: "k" },
    );
    assert.equal(await trigger.webhook?.activate?.(ctx as never), null);
    assert.equal(await trigger.webhook?.deactivate?.(ctx as never), null);
    assert.equal(calls.length, 0);
  });
});
