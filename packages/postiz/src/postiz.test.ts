// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { normalizeBaseUrl, POSTIZ_API, postizAccess } from "./api";
import { postizConfig } from "./config";
import { postizCredential } from "./credential";
import { credentialTypes, nodes } from "./index";

const signal = new AbortController().signal;
type Cred = { type: string; data: Record<string, unknown> };
const cloud: Cred = { type: "postiz.api", data: { apiKey: "key_secret" } };
const hosted: Cred = {
  type: "postiz.api",
  data: { apiKey: "key_secret", baseUrl: "https://postiz.example.com/api/" },
};

const def: NodeDefinition = (() => {
  const found = nodes.find((entry) => entry.type === "postiz.api");
  if (!found) throw new Error("no postiz node");
  return found;
})();

type Call = { url: string; init: RequestInit };

/** Answers the calls in order. */
function mockFetch(answers: { body?: unknown; status?: number; empty?: boolean }[] = [{}]) {
  const calls: Call[] = [];
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? answers[answers.length - 1] ?? {};
    return new Response(answer.empty ? null : JSON.stringify(answer.body ?? {}), {
      status: answer.status ?? 200,
    });
  });
  return calls;
}

const run = async (
  config: Record<string, unknown>,
  options: { credential?: Cred; input?: unknown } = {},
) =>
  await def.run({
    config: def.config.parse(config),
    input: options.input ?? null,
    credential: options.credential ?? cloud,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);

const headerOf = (call: Call | undefined, name: string) =>
  new Headers(call?.init.headers).get(name);
const bodyOf = (call: Call | undefined) => JSON.parse(String(call?.init.body));

afterEach(() => mock.restoreAll());

describe("postiz package", () => {
  it("exports the node and the credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["postiz.api"],
    );
    assert.equal(credentialTypes[0]?.type, "postiz.api");
  });

  it("checks that the operation belongs to the resource", () => {
    assert.equal(postizConfig.safeParse({ resource: "group", operation: "create" }).success, false);
    assert.equal(postizConfig.safeParse({ resource: "post", operation: "create" }).success, true);
  });
});

describe("postiz credential", () => {
  it("uses the cloud address when the base URL is empty", () => {
    assert.equal(postizAccess(cloud).baseUrl, POSTIZ_API);
    assert.equal(postizAccess(cloud).apiKey, "key_secret");
  });

  it("adds /public/v1 to a host and keeps a full address", () => {
    assert.equal(normalizeBaseUrl("https://api.postiz.com"), "https://api.postiz.com/public/v1");
    assert.equal(normalizeBaseUrl("https://x.test/api/"), "https://x.test/api/public/v1");
    assert.equal(normalizeBaseUrl("https://x.test/api/public/v1/"), "https://x.test/api/public/v1");
  });

  it("rejects a missing key and a bad address", () => {
    assert.throws(() => postizAccess(null), /Postiz credential/);
    assert.throws(() => postizAccess({ type: "postiz.api", data: {} }), /no "apiKey"/);
    assert.throws(
      () => postizAccess({ type: "postiz.api", data: { apiKey: "k", baseUrl: "ftp://x" } }),
      /http or https/,
    );
    assert.throws(
      () => postizAccess({ type: "postiz.api", data: { apiKey: "k", baseUrl: "nope" } }),
      /not a valid URL/,
    );
  });

  it("tests the key with GET /is-connected", async () => {
    const calls = mockFetch([{ body: { connected: true } }]);
    await postizCredential.test?.(cloud as never);
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/is-connected");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headerOf(calls[0], "authorization"), "key_secret");
  });

  it("fails the test when the key is not connected", async () => {
    mockFetch([{ body: { connected: false } }]);
    await assert.rejects(
      () => postizCredential.test?.(cloud as never) ?? Promise.resolve(),
      /not connected/,
    );
  });
});

describe("postiz requests", () => {
  it("sends the key with no prefix, to a self-hosted address", async () => {
    const calls = mockFetch([{ body: [] }]);
    await run({ resource: "channel", operation: "getAll" }, { credential: hosted });
    assert.equal(calls[0]?.url, "https://postiz.example.com/api/public/v1/integrations");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headerOf(calls[0], "authorization"), "key_secret");
  });

  it("post.create: reference-shaped lists become the API body", async () => {
    const calls = mockFetch([{ body: [{ postId: "p1", integration: "i1" }] }]);
    const result = await run({
      resource: "post",
      operation: "create",
      type: "schedule",
      shortLink: true,
      date: "2026-12-14T10:00:00.000Z",
      order: "asc",
      interval: 5,
      tags: { tag: [{ value: "a", label: "A" }] },
      posts: {
        post: [
          {
            integrationId: "i1",
            group: "g1",
            settings: {
              setting: [
                { key: "__type", valueType: "string", stringValue: "x" },
                { key: "count", valueType: "number", numberValue: 3 },
                { key: "flag", valueType: "boolean", booleanValue: true },
                { key: "subreddit", valueType: "json", jsonValue: '[{"value":{"subreddit":"r"}}]' },
              ],
            },
            value: {
              contentItem: [
                {
                  content: "Hello",
                  image: {
                    imageItem: [{ id: "m1", path: "https://u/p.png", alt: "A pic" }],
                  },
                },
              ],
            },
          },
        ],
      },
    });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/posts");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headerOf(calls[0], "content-type"), "application/json");
    assert.deepEqual(bodyOf(calls[0]), {
      type: "schedule",
      shortLink: true,
      date: "2026-12-14T10:00:00.000Z",
      tags: [{ value: "a", label: "A" }],
      order: "asc",
      inter: 5,
      posts: [
        {
          integration: { id: "i1" },
          value: [
            { content: "Hello", image: [{ id: "m1", path: "https://u/p.png", alt: "A pic" }] },
          ],
          group: "g1",
          settings: {
            __type: "x",
            count: 3,
            flag: true,
            subreddit: [{ value: { subreddit: "r" } }],
          },
        },
      ],
    });
    assert.deepEqual(result, { port: "out", data: [{ postId: "p1", integration: "i1" }] });
  });

  it("post.create: a draft needs no posts, a non-draft does", async () => {
    const calls = mockFetch();
    await run({ resource: "post", operation: "create", type: "draft" });
    assert.deepEqual(bodyOf(calls[0]).posts, []);
    assert.ok(typeof bodyOf(calls[0]).date === "string");
    await assert.rejects(
      () => run({ resource: "post", operation: "create", type: "now" }),
      /at least one post/,
    );
  });

  it("post.getAll: GET /posts with the range and the customer", async () => {
    const calls = mockFetch([{ body: { posts: [] } }]);
    await run({
      resource: "post",
      operation: "getAll",
      startDate: "2026-01-01T00:00:00.000Z",
      endDate: "2026-01-31T00:00:00.000Z",
      customer: "c1",
    });
    const url = new URL(calls[0]?.url ?? "");
    assert.equal(url.pathname, "/public/v1/posts");
    assert.equal(url.searchParams.get("startDate"), "2026-01-01T00:00:00.000Z");
    assert.equal(url.searchParams.get("endDate"), "2026-01-31T00:00:00.000Z");
    assert.equal(url.searchParams.get("customer"), "c1");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(calls[0]?.init.body, undefined);
    await assert.rejects(() => run({ resource: "post", operation: "getAll" }), /startDate/);
  });

  it("post.delete: DELETE /posts/{id}, and an empty answer is a success", async () => {
    const calls = mockFetch([{ empty: true }]);
    const result = await run({ resource: "post", operation: "delete", postId: "p 1" });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/posts/p%201");
    assert.equal(calls[0]?.init.method, "DELETE");
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("post.deleteByGroup: DELETE /posts/group/{group}", async () => {
    const calls = mockFetch();
    await run({ resource: "post", operation: "deleteByGroup", group: "g1" });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/posts/group/g1");
    assert.equal(calls[0]?.init.method, "DELETE");
  });

  it("post.getMissingContent: GET /posts/{id}/missing", async () => {
    const calls = mockFetch([{ body: [] }]);
    await run({ resource: "post", operation: "getMissingContent", postId: "p1" });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/posts/p1/missing");
    assert.equal(calls[0]?.init.method, "GET");
  });

  it("post.updateReleaseId: PUT /posts/{id}/release-id", async () => {
    const calls = mockFetch();
    await run({ resource: "post", operation: "updateReleaseId", postId: "p1", releaseId: "r9" });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/posts/p1/release-id");
    assert.equal(calls[0]?.init.method, "PUT");
    assert.deepEqual(bodyOf(calls[0]), { releaseId: "r9" });
  });

  it("post.changeStatus: PUT /posts/{id}/status", async () => {
    const calls = mockFetch();
    await run({ resource: "post", operation: "changeStatus", postId: "p1", status: "draft" });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/posts/p1/status");
    assert.equal(calls[0]?.init.method, "PUT");
    assert.deepEqual(bodyOf(calls[0]), { status: "draft" });
  });

  it("post.updateSettings: PUT /posts/{id}/settings", async () => {
    const calls = mockFetch();
    await run({
      resource: "post",
      operation: "updateSettings",
      postId: "p1",
      postSettings: '{"who_can_reply_post":"everyone"}',
    });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/posts/p1/settings");
    assert.equal(calls[0]?.init.method, "PUT");
    assert.deepEqual(bodyOf(calls[0]), { settings: { who_can_reply_post: "everyone" } });
    await assert.rejects(
      () =>
        run({ resource: "post", operation: "updateSettings", postId: "p1", postSettings: "[1]" }),
      /JSON object/,
    );
  });

  it("post.updateAttachments: PUT /posts/{id}/attachments, and an empty list", async () => {
    const calls = mockFetch();
    await run({
      resource: "post",
      operation: "updateAttachments",
      postId: "p1",
      attachments: { imageItem: [{ id: "m1", path: "https://u/v.mp4", thumbnailTimestamp: 3000 }] },
    });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/posts/p1/attachments");
    assert.equal(calls[0]?.init.method, "PUT");
    assert.deepEqual(bodyOf(calls[0]), {
      attachments: [{ id: "m1", path: "https://u/v.mp4", thumbnailTimestamp: 3000 }],
    });
    await run({ resource: "post", operation: "updateAttachments", postId: "p1" });
    assert.deepEqual(bodyOf(calls[1]), { attachments: [] });
  });

  it("channel.getAll: GET /integrations with the group filter", async () => {
    const calls = mockFetch([{ body: [{ id: "i1" }] }]);
    const result = await run({ resource: "channel", operation: "getAll", customer: "c1" });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/integrations?group=c1");
    assert.deepEqual(result, { port: "out", data: [{ id: "i1" }] });
  });

  it("channel.delete: DELETE /integrations/{id}", async () => {
    const calls = mockFetch();
    await run({ resource: "channel", operation: "delete", integrationId: "i1" });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/integrations/i1");
    assert.equal(calls[0]?.init.method, "DELETE");
  });

  it("channel.getOAuthUrl: GET /social/{platform} with refresh", async () => {
    const calls = mockFetch([{ body: { url: "https://auth" } }]);
    await run({ resource: "channel", operation: "getOAuthUrl", integration: "x", refresh: "i1" });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/social/x?refresh=i1");
    assert.equal(calls[0]?.init.method, "GET");
  });

  it("channel.createConnectLink: POST /integrations/connect", async () => {
    const calls = mockFetch([{ body: { url: "https://link" }, status: 201 }]);
    await run({
      resource: "channel",
      operation: "createConnectLink",
      integration: "linkedin",
      redirectUrl: "https://app.test/done",
    });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/integrations/connect");
    assert.equal(calls[0]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[0]), {
      integration: "linkedin",
      redirectUrl: "https://app.test/done",
    });
  });

  it("channel.getSettings: GET /integration-settings/{id}", async () => {
    const calls = mockFetch();
    await run({ resource: "channel", operation: "getSettings", integrationId: "i1" });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/integration-settings/i1");
    assert.equal(calls[0]?.init.method, "GET");
  });

  it("channel.triggerTool: POST /integration-trigger/{id} with text values", async () => {
    const calls = mockFetch([{ body: { output: [] } }]);
    await run({
      resource: "channel",
      operation: "triggerTool",
      integrationId: "i1",
      methodName: "searchAudio",
      triggerData: '{"query":"summer","limit":5}',
    });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/integration-trigger/i1");
    assert.equal(calls[0]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[0]), {
      methodName: "searchAudio",
      data: { query: "summer", limit: "5" },
    });
  });

  it("channel.checkConnection, getAccount, findSlot", async () => {
    const calls = mockFetch();
    await run({ resource: "channel", operation: "checkConnection" });
    await run({ resource: "channel", operation: "getAccount" });
    await run({ resource: "channel", operation: "findSlot", integrationId: "i1" });
    assert.deepEqual(
      calls.map((call) => `${call.init.method} ${new URL(call.url).pathname}`),
      ["GET /public/v1/is-connected", "GET /public/v1/me", "GET /public/v1/find-slot/i1"],
    );
  });

  it("group.getAll: GET /groups", async () => {
    const calls = mockFetch([{ body: [] }]);
    await run({ resource: "group", operation: "getAll" });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/groups");
  });

  it("analytics: channel and post, with the days", async () => {
    const calls = mockFetch([{ body: [] }]);
    await run({
      resource: "analytics",
      operation: "getPlatform",
      integrationId: "i1",
      lookbackDays: 30,
    });
    await run({ resource: "analytics", operation: "getPost", postId: "p1" });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/analytics/i1?date=30");
    assert.equal(calls[1]?.url, "https://api.postiz.com/public/v1/analytics/post/p1?date=7");
  });

  it("notification.getAll: page 1 is page 0 of the API", async () => {
    const calls = mockFetch();
    await run({ resource: "notification", operation: "getAll" });
    await run({ resource: "notification", operation: "getAll", page: 3 });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/notifications?page=0");
    assert.equal(calls[1]?.url, "https://api.postiz.com/public/v1/notifications?page=2");
  });

  it("media.uploadFile: multipart form with the file and adjust", async () => {
    const calls = mockFetch([{ body: { id: "m1", path: "https://u/a.png" } }]);
    const bytes = Buffer.from("hello");
    await run(
      { resource: "media", operation: "uploadFile", adjust: true },
      {
        input: {
          binary: {
            data: { data: bytes.toString("base64"), mimeType: "image/png", fileName: "a.png" },
          },
        },
      },
    );
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/upload");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headerOf(calls[0], "content-type"), null);
    const form = calls[0]?.init.body;
    assert.ok(form instanceof FormData);
    const file = form.get("file");
    assert.ok(file instanceof File);
    assert.equal(file.name, "a.png");
    assert.equal(file.type, "image/png");
    assert.equal(await file.text(), "hello");
    assert.equal(form.get("adjust"), "true");
  });

  it("media.uploadFile: a missing binary property fails", async () => {
    mockFetch();
    await assert.rejects(() =>
      run({ resource: "media", operation: "uploadFile" }, { input: { binary: {} } }),
    );
  });

  it("media.uploadFromUrl: POST /upload-from-url", async () => {
    const calls = mockFetch();
    await run({ resource: "media", operation: "uploadFromUrl", url: "https://u/a.png" });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/upload-from-url");
    assert.equal(calls[0]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[0]), { url: "https://u/a.png", adjust: false });
  });

  it("media.getStatus and media.getAll", async () => {
    const calls = mockFetch();
    await run({ resource: "media", operation: "getStatus", mediaId: "m1" });
    await run({ resource: "media", operation: "getAll", page: 2, search: "cover" });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/media/m1/status");
    assert.equal(calls[1]?.url, "https://api.postiz.com/public/v1/media?page=2&search=cover");
  });

  it("video.generate: custom parameters are JSON when they can be", async () => {
    const calls = mockFetch([{ body: [{ id: "v1", path: "https://u/v.mp4" }] }]);
    await run({
      resource: "video",
      operation: "generate",
      videoType: "veo3",
      output: "horizontal",
      customParameters: {
        parameter: [
          { key: "prompt", value: "a sunset" },
          { key: "images", value: '[{"id":"1","path":"https://u/1.png"}]' },
        ],
      },
    });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/generate-video");
    assert.equal(calls[0]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[0]), {
      type: "veo3",
      output: "horizontal",
      customParams: { prompt: "a sunset", images: [{ id: "1", path: "https://u/1.png" }] },
    });
  });

  it("video.runFunction: POST /video/function with params", async () => {
    const calls = mockFetch();
    await run({
      resource: "video",
      operation: "runFunction",
      functionName: "loadVoices",
      identifier: "image-text-slides",
      additionalParameters: { parameter: [{ key: "lang", value: "en" }] },
    });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/video/function");
    assert.equal(calls[0]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[0]), {
      functionName: "loadVoices",
      identifier: "image-text-slides",
      params: { lang: "en" },
    });
  });

  it("clipping: create, get, getAll", async () => {
    const calls = mockFetch();
    await run({
      resource: "clipping",
      operation: "create",
      url: "https://youtu.be/abc",
      clipIntegrations: "i1, i2",
      clipCount: 3,
      clipFit: "crop",
    });
    await run({ resource: "clipping", operation: "get", clippingId: "c1" });
    await run({ resource: "clipping", operation: "getAll", page: 2 });
    assert.equal(calls[0]?.url, "https://api.postiz.com/public/v1/clipping");
    assert.equal(calls[0]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[0]), {
      url: "https://youtu.be/abc",
      integrations: ["i1", "i2"],
      clips: 3,
      fit: "crop",
    });
    assert.equal(calls[1]?.url, "https://api.postiz.com/public/v1/clipping/c1");
    assert.equal(calls[2]?.url, "https://api.postiz.com/public/v1/clipping?page=2");
  });

  it("names the missing field", async () => {
    mockFetch();
    await assert.rejects(
      () => run({ resource: "post", operation: "delete" }),
      /"postId" is needed/,
    );
  });
});

describe("postiz errors", () => {
  it("has the status, the message, and a hint, and never the key", async () => {
    mockFetch([{ status: 429, body: { message: "Too many requests" } }]);
    await assert.rejects(
      () => run({ resource: "group", operation: "getAll" }),
      (error: Error) => {
        assert.match(error.message, /GET \/groups failed \(429\)/);
        assert.match(error.message, /Too many requests/);
        assert.match(error.message, /rate limit/);
        assert.doesNotMatch(error.message, /key_secret/);
        return true;
      },
    );
  });

  it("explains a 401", async () => {
    mockFetch([{ status: 401, body: {} }]);
    await assert.rejects(() => run({ resource: "group", operation: "getAll" }), /API key/);
  });
});
