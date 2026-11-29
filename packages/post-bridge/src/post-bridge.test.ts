// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { postBridgeAccess } from "./api";
import { postBridgeConfig } from "./config";
import { postBridgeCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: "post-bridge.api", data: { apiKey: "pb_secret" } };

const definition = (): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === "post-bridge.api");
  if (!found) throw new Error("no node post-bridge.api");
  return found;
};

type Call = { url: URL; init: RequestInit };

/** Answers the calls in order. */
function mockFetch(answers: { body?: unknown; status?: number }[]) {
  const calls: Call[] = [];
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: new URL(String(url)), init });
    const answer = answers[calls.length - 1] ?? {};
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 });
  });
  return calls;
}

const run = async (config: Record<string, unknown>, input: unknown = null) => {
  const node = definition();
  return await node.run({
    config: node.config.parse(config),
    input,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

const headersOf = (call: Call) => new Headers(call.init.headers);
const bodyOf = (call: Call) => JSON.parse(String(call.init.body)) as unknown;

afterEach(() => mock.restoreAll());

describe("post-bridge package", () => {
  it("exports the node and the credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["post-bridge.api"],
    );
    assert.equal(credentialTypes[0]?.type, "post-bridge.api");
  });

  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      postBridgeConfig.safeParse({ resource: "postResult", operation: "create" }).success,
      false,
    );
    assert.equal(
      postBridgeConfig.safeParse({ resource: "analytics", operation: "sync" }).success,
      true,
    );
  });

  it("needs an API key and uses the default or a custom address", () => {
    assert.throws(() => postBridgeAccess(null), /needs a Post Bridge credential/);
    assert.throws(() => postBridgeAccess({ type: "post-bridge.api", data: {} }), /apiKey/);
    assert.equal(postBridgeAccess(credential).baseUrl, "https://api.post-bridge.com");
    assert.equal(
      postBridgeAccess({
        type: "post-bridge.api",
        data: { apiKey: "k", baseUrl: "http://x.test/" },
      }).baseUrl,
      "http://x.test",
    );
    assert.throws(
      () =>
        postBridgeAccess({ type: "post-bridge.api", data: { apiKey: "k", baseUrl: "ftp://x" } }),
      /http or https/,
    );
  });

  it("tests the credential with a cheap read", async () => {
    const calls = mockFetch([{ body: { data: [], meta: {} } }]);
    await postBridgeCredential.test?.({ ...credential, id: "c1", name: "n" } as never);
    assert.equal(calls[0]?.url.pathname, "/v1/social-accounts");
    assert.equal(calls[0]?.url.searchParams.get("limit"), "1");
    assert.equal(headersOf(calls[0] as Call).get("authorization"), "Bearer pb_secret");
  });
});

describe("post operations", () => {
  it("creates a post now with media and platform settings", async () => {
    const calls = mockFetch([{ body: { id: "p1" } }]);
    const result = await run({
      resource: "post",
      operation: "create",
      caption: "Hello",
      socialAccounts: "12, 34",
      media: "m1,m2",
      processingEnabled: false,
      platformConfigurations: '{"tiktok":{"privacy_status":"private"}}',
      accountConfigurations: '{"account_configurations":[{"account_id":12,"caption":"X"}]}',
    });
    const call = calls[0] as Call;
    assert.equal(call.init.method, "POST");
    assert.equal(call.url.href, "https://api.post-bridge.com/v1/posts");
    assert.equal(headersOf(call).get("authorization"), "Bearer pb_secret");
    assert.equal(headersOf(call).get("content-type"), "application/json");
    assert.deepEqual(bodyOf(call), {
      caption: "Hello",
      social_accounts: [12, 34],
      media: ["m1", "m2"],
      processing_enabled: false,
      platform_configurations: { tiktok: { privacy_status: "private" } },
      account_configurations: { account_configurations: [{ account_id: 12, caption: "X" }] },
    });
    assert.deepEqual(result, { port: "out", data: { id: "p1" } });
  });

  it("schedules a post, uses the queue, and saves a draft", async () => {
    const calls = mockFetch([{}, {}, {}, {}]);
    await run({
      resource: "post",
      operation: "create",
      caption: "A",
      socialAccounts: "1",
      scheduleMode: "at",
      scheduledAt: "2026-12-31T23:59:00Z",
      mediaUrls: "https://a.test/1.jpg",
    });
    assert.deepEqual(bodyOf(calls[0] as Call), {
      caption: "A",
      social_accounts: [1],
      media_urls: ["https://a.test/1.jpg"],
      scheduled_at: "2026-12-31T23:59:00Z",
    });
    await run({
      resource: "post",
      operation: "create",
      caption: "A",
      socialAccounts: "1",
      scheduleMode: "queue",
    });
    assert.equal((bodyOf(calls[1] as Call) as { use_queue: unknown }).use_queue, true);
    await run({
      resource: "post",
      operation: "create",
      caption: "A",
      socialAccounts: "1",
      scheduleMode: "queue",
      queueTimezone: "America/New_York",
    });
    assert.deepEqual((bodyOf(calls[2] as Call) as { use_queue: unknown }).use_queue, {
      timezone: "America/New_York",
    });
    await run({ resource: "post", operation: "create", socialAccounts: "1", isDraft: true });
    assert.deepEqual(bodyOf(calls[3] as Call), { social_accounts: [1], is_draft: true });
  });

  it("checks the fields of a new post", () => {
    const parse = (config: Record<string, unknown>) =>
      postBridgeConfig.parse({ resource: "post", operation: "create", ...config });
    assert.throws(() => buildRequest(parse({ socialAccounts: "1" })), /caption/);
    assert.throws(() => buildRequest(parse({ caption: "A" })), /socialAccounts/);
    assert.throws(() => buildRequest(parse({ caption: "A", socialAccounts: "x" })), /not a social/);
    assert.throws(
      () => buildRequest(parse({ caption: "A", socialAccounts: "1", scheduleMode: "at" })),
      /scheduledAt/,
    );
    assert.throws(
      () =>
        buildRequest(
          parse({ caption: "A", socialAccounts: "1", scheduleMode: "at", scheduledAt: "soon" }),
        ),
      /not a date/,
    );
    assert.throws(
      () =>
        buildRequest(parse({ caption: "A", socialAccounts: "1", platformConfigurations: "[]" })),
      /JSON object/,
    );
    assert.throws(
      () => buildRequest(parse({ caption: "A", socialAccounts: "1", platformConfigurations: "{" })),
      /not valid JSON/,
    );
  });

  it("uploads the files of the input and adds them to a new post", async () => {
    const calls = mockFetch([
      { body: { media_id: "m9", upload_url: "https://storage.test/put?sig=1", name: "a.png" } },
      {},
      { body: { id: "p2" } },
    ]);
    const file = {
      data: Buffer.from("png-bytes").toString("base64"),
      mimeType: "image/png",
      fileName: "a.png",
    };
    await run(
      {
        resource: "post",
        operation: "create",
        caption: "With image",
        socialAccounts: "5",
        media: "m1",
        binaryPropertyNames: "data",
      },
      { binary: { data: file } },
    );
    assert.equal(calls[0]?.url.pathname, "/v1/media/create-upload-url");
    assert.deepEqual(bodyOf(calls[0] as Call), {
      name: "a.png",
      mime_type: "image/png",
      size_bytes: 9,
    });
    assert.equal(calls[1]?.url.href, "https://storage.test/put?sig=1");
    assert.equal(calls[1]?.init.method, "PUT");
    assert.equal(headersOf(calls[1] as Call).get("authorization"), null);
    assert.equal(headersOf(calls[1] as Call).get("content-type"), "image/png");
    assert.deepEqual(bodyOf(calls[2] as Call), {
      caption: "With image",
      social_accounts: [5],
      media: ["m1", "m9"],
    });
  });

  it("lists posts with filters and pages", async () => {
    const calls = mockFetch([
      { body: { data: [{ id: "a" }, { id: "b" }], meta: { total: 3, next: "u" } } },
      { body: { data: [{ id: "c" }], meta: { total: 3, next: null } } },
    ]);
    const result = await run({
      resource: "post",
      operation: "getAll",
      platforms: "instagram, tiktok",
      statuses: "scheduled",
      returnAll: true,
    });
    const first = calls[0] as Call;
    assert.equal(first.init.method, "GET");
    assert.equal(first.url.pathname, "/v1/posts");
    assert.deepEqual(first.url.searchParams.getAll("platform"), ["instagram", "tiktok"]);
    assert.deepEqual(first.url.searchParams.getAll("status"), ["scheduled"]);
    assert.equal(first.url.searchParams.get("offset"), "0");
    assert.equal(first.url.searchParams.get("limit"), "100");
    assert.equal(first.init.body, undefined);
    assert.equal(calls[1]?.url.searchParams.get("offset"), "2");
    assert.deepEqual(result, { port: "out", data: [{ id: "a" }, { id: "b" }, { id: "c" }] });
  });

  it("stops a list at the limit", async () => {
    const calls = mockFetch([{ body: { data: [{ id: "a" }, { id: "b" }], meta: { total: 9 } } }]);
    const result = await run({ resource: "post", operation: "getAll", limit: 1 });
    assert.equal(calls[0]?.url.searchParams.get("limit"), "1");
    assert.deepEqual(result, { port: "out", data: [{ id: "a" }] });
  });

  it("rejects an unknown platform or status filter", () => {
    const parse = (config: Record<string, unknown>) =>
      postBridgeConfig.parse({ resource: "post", operation: "getAll", ...config });
    assert.throws(() => buildRequest(parse({ platforms: "myspace" })), /not a value/);
    assert.throws(() => buildRequest(parse({ statuses: "lost" })), /not a value/);
  });

  it("gets, updates, and deletes a post", async () => {
    const calls = mockFetch([{}, {}, {}, {}, {}]);
    await run({ resource: "post", operation: "get", id: "p/1" });
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(calls[0]?.url.pathname, "/v1/posts/p%2F1");

    await run({
      resource: "post",
      operation: "update",
      id: "p1",
      caption: "New",
      updateScheduleMode: "at",
      scheduledAtUpdate: "2026-12-31T23:59:00Z",
      draftState: "send",
    });
    assert.equal(calls[1]?.init.method, "PATCH");
    assert.equal(calls[1]?.url.pathname, "/v1/posts/p1");
    assert.deepEqual(bodyOf(calls[1] as Call), {
      caption: "New",
      scheduled_at: "2026-12-31T23:59:00Z",
      is_draft: false,
    });

    await run({ resource: "post", operation: "update", id: "p1", updateScheduleMode: "now" });
    assert.deepEqual(bodyOf(calls[2] as Call), { scheduled_at: null });

    await run({
      resource: "post",
      operation: "update",
      id: "p1",
      socialAccounts: "7",
      media: "m1",
      draftState: "draft",
    });
    assert.deepEqual(bodyOf(calls[3] as Call), {
      social_accounts: [7],
      media: ["m1"],
      is_draft: true,
    });

    await run({ resource: "post", operation: "delete", id: "p1" });
    assert.equal(calls[4]?.init.method, "DELETE");
    assert.equal(calls[4]?.url.pathname, "/v1/posts/p1");
  });

  it("needs an ID and a field to update a post", () => {
    const parse = (config: Record<string, unknown>) =>
      postBridgeConfig.parse({ resource: "post", operation: "update", ...config });
    assert.throws(() => buildRequest(parse({ caption: "A" })), /"id" is needed/);
    assert.throws(() => buildRequest(parse({ id: "p1" })), /field to change/);
  });
});

describe("media operations", () => {
  it("uploads binary data in two steps", async () => {
    const calls = mockFetch([
      { body: { media_id: "m1", upload_url: "https://storage.test/put", name: "clip.mp4" } },
      {},
    ]);
    const bytes = Buffer.from("video-bytes");
    const result = await run(
      { resource: "media", operation: "upload", binaryPropertyName: "video" },
      {
        binary: {
          video: { data: bytes.toString("base64"), mimeType: "video/mp4", fileName: "clip.mp4" },
        },
      },
    );
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(calls[0]?.url.href, "https://api.post-bridge.com/v1/media/create-upload-url");
    assert.equal(headersOf(calls[0] as Call).get("authorization"), "Bearer pb_secret");
    assert.deepEqual(bodyOf(calls[0] as Call), {
      name: "clip.mp4",
      mime_type: "video/mp4",
      size_bytes: bytes.byteLength,
    });
    assert.equal(calls[1]?.init.method, "PUT");
    assert.equal(calls[1]?.url.href, "https://storage.test/put");
    assert.equal(headersOf(calls[1] as Call).get("content-type"), "video/mp4");
    const sent = calls[1]?.init.body as Blob;
    assert.equal(Buffer.from(await sent.arrayBuffer()).toString(), "video-bytes");
    assert.deepEqual(result, {
      port: "out",
      data: { media_id: "m1", name: "clip.mp4", mime_type: "video/mp4", size_bytes: 11 },
    });
  });

  it("uses the file name and file type of the config for an upload", async () => {
    const calls = mockFetch([
      { body: { media_id: "m2", upload_url: "https://storage.test/p" } },
      {},
    ]);
    await run(
      {
        resource: "media",
        operation: "upload",
        fileName: "cover.jpg",
        mimeType: "image/jpeg",
      },
      {
        binary: {
          data: { data: Buffer.from("x").toString("base64"), mimeType: "application/octet-stream" },
        },
      },
    );
    assert.deepEqual(bodyOf(calls[0] as Call), {
      name: "cover.jpg",
      mime_type: "image/jpeg",
      size_bytes: 1,
    });
  });

  it("refuses a file type that Post Bridge cannot take, and a failed PUT", async () => {
    mockFetch([]);
    await assert.rejects(
      run(
        { resource: "media", operation: "upload" },
        { binary: { data: { data: "eA==", mimeType: "image/gif", fileName: "a.gif" } } },
      ),
      /cannot upload "image\/gif"/,
    );
    mock.restoreAll();
    mockFetch([{ body: { media_id: "m", upload_url: "https://storage.test/p" } }, { status: 403 }]);
    await assert.rejects(
      run(
        { resource: "media", operation: "upload" },
        { binary: { data: { data: "eA==", mimeType: "image/png", fileName: "a.png" } } },
      ),
      /upload failed \(403\)/,
    );
  });

  it("creates an upload URL without a file", async () => {
    const calls = mockFetch([
      { body: { media_id: "m3", upload_url: "https://s.test/u", name: "a.png" } },
    ]);
    const result = await run({
      resource: "media",
      operation: "createUploadUrl",
      fileName: "a.png",
      mimeType: "image/png",
      sizeBytes: 1234,
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(calls[0]?.url.pathname, "/v1/media/create-upload-url");
    assert.deepEqual(bodyOf(calls[0] as Call), {
      name: "a.png",
      mime_type: "image/png",
      size_bytes: 1234,
    });
    assert.deepEqual(result, {
      port: "out",
      data: { media_id: "m3", upload_url: "https://s.test/u", name: "a.png" },
    });
  });

  it("lists, gets, and deletes media", async () => {
    const calls = mockFetch([
      { body: { data: [{ id: "m1" }], meta: { total: 1, next: null } } },
      {},
      {},
    ]);
    await run({
      resource: "media",
      operation: "getAll",
      postIds: "p1,p2",
      mediaTypes: "image,video",
    });
    const list = calls[0] as Call;
    assert.equal(list.init.method, "GET");
    assert.equal(list.url.pathname, "/v1/media");
    assert.deepEqual(list.url.searchParams.getAll("post_id"), ["p1", "p2"]);
    assert.deepEqual(list.url.searchParams.getAll("type"), ["image", "video"]);
    await run({ resource: "media", operation: "get", id: "m1" });
    assert.equal(calls[1]?.init.method, "GET");
    assert.equal(calls[1]?.url.pathname, "/v1/media/m1");
    await run({ resource: "media", operation: "delete", id: "m1" });
    assert.equal(calls[2]?.init.method, "DELETE");
    assert.equal(calls[2]?.url.pathname, "/v1/media/m1");
  });
});

describe("social account operations", () => {
  it("lists accounts with filters", async () => {
    const calls = mockFetch([{ body: { data: [{ id: 1 }], meta: { total: 1 } } }]);
    await run({
      resource: "socialAccount",
      operation: "getAll",
      platforms: "instagram",
      usernames: "acme,beta",
      externalRef: "salon_42",
      workspaceId: "w1",
    });
    const url = (calls[0] as Call).url;
    assert.equal(url.pathname, "/v1/social-accounts");
    assert.deepEqual(url.searchParams.getAll("platform"), ["instagram"]);
    assert.deepEqual(url.searchParams.getAll("username"), ["acme", "beta"]);
    assert.equal(url.searchParams.get("external_ref"), "salon_42");
    assert.equal(url.searchParams.get("workspace_id"), "w1");
  });

  it("gets and disconnects an account by number", async () => {
    const calls = mockFetch([{}, {}]);
    await run({ resource: "socialAccount", operation: "get", id: "12" });
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(calls[0]?.url.pathname, "/v1/social-accounts/12");
    await run({ resource: "socialAccount", operation: "disconnect", id: "12" });
    assert.equal(calls[1]?.init.method, "DELETE");
    assert.equal(calls[1]?.url.pathname, "/v1/social-accounts/12");
    assert.throws(
      () =>
        buildRequest(
          postBridgeConfig.parse({ resource: "socialAccount", operation: "get", id: "ab" }),
        ),
      /must be a number/,
    );
  });

  it("creates a connect link", async () => {
    const calls = mockFetch([{ body: { url: "https://link.test" } }]);
    await run({
      resource: "socialAccount",
      operation: "createConnectLink",
      connectPlatform: "linkedin",
      returnUrl: "https://app.test/cb",
      externalRef: "c1",
      expiresIn: 3600,
    });
    const call = calls[0] as Call;
    assert.equal(call.init.method, "POST");
    assert.equal(call.url.pathname, "/v1/social-accounts/connect-link");
    assert.deepEqual(bodyOf(call), {
      platform: "linkedin",
      return_url: "https://app.test/cb",
      external_ref: "c1",
      expires_in: 3600,
    });
  });

  it("searches Instagram audio", async () => {
    const calls = mockFetch([{}]);
    await run({
      resource: "socialAccount",
      operation: "searchInstagramAudio",
      id: "7",
      audioQuery: "summer",
      audioType: "music",
    });
    const call = calls[0] as Call;
    assert.equal(call.init.method, "GET");
    assert.equal(call.url.pathname, "/v1/social-accounts/7/instagram-audio");
    assert.equal(call.url.searchParams.get("query"), "summer");
    assert.equal(call.url.searchParams.get("type"), "music");
  });
});

describe("post result and analytics operations", () => {
  it("lists and gets post results", async () => {
    const calls = mockFetch([{ body: { data: [], meta: { total: 0 } } }, {}]);
    await run({
      resource: "postResult",
      operation: "getAll",
      postIds: "p1",
      platforms: "tiktok,youtube",
    });
    const list = calls[0] as Call;
    assert.equal(list.url.pathname, "/v1/post-results");
    assert.deepEqual(list.url.searchParams.getAll("post_id"), ["p1"]);
    assert.deepEqual(list.url.searchParams.getAll("platform"), ["tiktok", "youtube"]);
    await run({ resource: "postResult", operation: "get", id: "r1" });
    assert.equal(calls[1]?.init.method, "GET");
    assert.equal(calls[1]?.url.pathname, "/v1/post-results/r1");
  });

  it("lists analytics with filters", async () => {
    const calls = mockFetch([{ body: { data: [], meta: { total: 0 } } }]);
    await run({
      resource: "analytics",
      operation: "getAll",
      analyticsPlatform: "tiktok",
      postResultIds: "r1,r2",
      timeframe: "7d",
      analyticsMediaType: "video",
    });
    const url = (calls[0] as Call).url;
    assert.equal(url.pathname, "/v1/analytics");
    assert.equal(url.searchParams.get("platform"), "tiktok");
    assert.deepEqual(url.searchParams.getAll("post_result_id"), ["r1", "r2"]);
    assert.equal(url.searchParams.get("timeframe"), "7d");
    assert.equal(url.searchParams.get("media_type"), "video");
  });

  it("gets analytics, daily analytics, and syncs", async () => {
    const calls = mockFetch([{}, {}, {}, {}]);
    await run({ resource: "analytics", operation: "get", id: "a1" });
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(calls[0]?.url.pathname, "/v1/analytics/a1");
    await run({ resource: "analytics", operation: "getDaily", id: "a1" });
    assert.equal(calls[1]?.url.pathname, "/v1/analytics/a1/daily");
    await run({ resource: "analytics", operation: "sync", analyticsPlatform: "youtube" });
    assert.equal(calls[2]?.init.method, "POST");
    assert.equal(calls[2]?.url.pathname, "/v1/analytics/sync");
    assert.equal(calls[2]?.url.searchParams.get("platform"), "youtube");
    assert.equal(calls[2]?.init.body, undefined);
    await run({ resource: "analytics", operation: "sync" });
    assert.equal(calls[3]?.url.search, "");
  });
});

describe("errors", () => {
  it("shows the API error without the key", async () => {
    mockFetch([{ status: 400, body: { error: ["caption is too long", "no media"] } }]);
    await assert.rejects(run({ resource: "post", operation: "get", id: "p1" }), (error: Error) => {
      assert.match(error.message, /POST|GET \/v1\/posts\/p1 failed \(400\)/);
      assert.match(error.message, /caption is too long; no media/);
      assert.doesNotMatch(error.message, /pb_secret/);
      return true;
    });
  });

  it("gives a hint for a rate limit", async () => {
    mockFetch([{ status: 429, body: { message: "slow down" } }]);
    await assert.rejects(
      run({ resource: "analytics", operation: "sync" }),
      /slow down\. The rate limit is reached/,
    );
  });
});
