// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callYouTube, YOUTUBE_CREDENTIAL, youtubeAccess, youtubeErrorOf } from "./api";
import { youtubeConfig } from "./config";
import { youtubeCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { accessToken: "yt-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: YOUTUBE_CREDENTIAL, data: { accessToken: "yt-secret-token" } };

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; text?: string };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const body = answer.text ?? (answer.status === 204 ? "" : JSON.stringify(answer.body ?? {}));
    return new Response(answer.status === 204 ? null : body, {
      status: answer.status ?? 200,
    });
  });
  return calls;
}

const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("youtube.api");
  return await definition.run({
    config: definition.config.parse(config),
    input: null,
    credential: cred,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

afterEach(() => mock.restoreAll());

describe("youtube config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(youtubeConfig.safeParse({ resource: "video", operation: "list" }).success, false);
    assert.equal(youtubeConfig.safeParse({ resource: "search", operation: "list" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["youtube.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["youtube.accessToken"],
    );
  });
});

describe("youtube credential", () => {
  it("needs the right type and a token", () => {
    assert.throws(() => youtubeAccess(null), /needs a YouTube access token credential/);
    assert.throws(
      () => youtubeAccess({ type: YOUTUBE_CREDENTIAL, data: { accessToken: " " } }),
      /no "accessToken"/,
    );
  });

  it("tests the token with the authenticated channel endpoint", async () => {
    const calls = mockFetch([{ body: { items: [{ id: "UC123" }] } }]);
    await youtubeCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/youtube/v3/channels");
    assert.equal(urlOf(calls[0]).searchParams.get("part"), "id");
    assert.equal(urlOf(calls[0]).searchParams.get("mine"), "true");
    assert.equal(headersOf(calls[0]).authorization, "Bearer yt-secret-token");
  });

  it("fails the test with the YouTube message", async () => {
    mockFetch([
      {
        status: 401,
        body: {
          error: { message: "Invalid Credentials", errors: [{ message: "Invalid Credentials" }] },
        },
      },
    ]);
    await assert.rejects(
      Promise.resolve(youtubeCredential.test?.(credential as never)),
      /Invalid Credentials.*did not accept the access token/,
    );
  });
});

describe("youtube requests", () => {
  it("gets a video", () => {
    const request = buildRequest(
      youtubeConfig.parse({ resource: "video", operation: "get", videoId: "dQw4w9WgXcQ" }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/videos",
      query: {
        part: "snippet,statistics,contentDetails",
        id: "dQw4w9WgXcQ",
      },
    });
  });

  it("gets a channel", () => {
    const request = buildRequest(
      youtubeConfig.parse({ resource: "channel", operation: "get", channelId: "UC123" }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/channels",
      query: {
        part: "snippet,statistics,contentDetails",
        id: "UC123",
      },
    });
  });

  it("gets a playlist", () => {
    const request = buildRequest(
      youtubeConfig.parse({ resource: "playlist", operation: "get", playlistId: "PL123" }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/playlists",
      query: {
        part: "snippet,contentDetails",
        id: "PL123",
      },
    });
  });

  it("lists playlists by channel", () => {
    const request = buildRequest(
      youtubeConfig.parse({
        resource: "playlist",
        operation: "listByChannel",
        channelId: "UC123",
        maxResults: 25,
        pageToken: "next-page",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/playlists",
      query: {
        part: "snippet,contentDetails",
        channelId: "UC123",
        maxResults: 25,
        pageToken: "next-page",
      },
    });
  });

  it("searches", () => {
    const request = buildRequest(
      youtubeConfig.parse({
        resource: "search",
        operation: "list",
        query: "zerodot",
        type: "video",
        maxResults: 10,
        pageToken: "tok",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/search",
      query: {
        part: "snippet",
        q: "zerodot",
        type: "video",
        maxResults: 10,
        pageToken: "tok",
      },
    });
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(youtubeConfig.parse({ resource: "video", operation: "get" })),
      /needs "videoId"/,
    );
    assert.throws(
      () => buildRequest(youtubeConfig.parse({ resource: "channel", operation: "get" })),
      /needs "channelId"/,
    );
    assert.throws(
      () => buildRequest(youtubeConfig.parse({ resource: "playlist", operation: "get" })),
      /needs "playlistId"/,
    );
    assert.throws(
      () => buildRequest(youtubeConfig.parse({ resource: "playlist", operation: "listByChannel" })),
      /needs "channelId"/,
    );
    assert.throws(
      () => buildRequest(youtubeConfig.parse({ resource: "search", operation: "list" })),
      /needs "query"/,
    );
  });
});

describe("youtube network calls", () => {
  it("sends bearer auth and user agent", async () => {
    const calls = mockFetch([{ body: { items: [{ id: "vid1" }] } }]);
    const result = await run({ resource: "video", operation: "get", videoId: "vid1" });
    assert.equal(
      calls[0]?.url,
      "https://www.googleapis.com/youtube/v3/videos?part=snippet%2Cstatistics%2CcontentDetails&id=vid1",
    );
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0]).authorization, "Bearer yt-secret-token");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.equal(headersOf(calls[0])["user-agent"], "zerodot");
    assert.equal(calls[0]?.init.redirect, "error");
    assert.deepEqual(result, { port: "out", data: { items: [{ id: "vid1" }] } });
  });

  it("runs get and list operations", async () => {
    const calls = mockFetch([
      { body: { items: [{ id: "v1" }] } },
      { body: { items: [{ id: "c1" }] } },
      { body: { items: [{ id: "p1" }] } },
      { body: { items: [{ id: "p2" }], nextPageToken: "n" } },
      { body: { items: [{ id: { videoId: "s1" } }] } },
    ]);

    assert.deepEqual(await run({ resource: "video", operation: "get", videoId: "v1" }), {
      port: "out",
      data: { items: [{ id: "v1" }] },
    });
    assert.deepEqual(await run({ resource: "channel", operation: "get", channelId: "c1" }), {
      port: "out",
      data: { items: [{ id: "c1" }] },
    });
    assert.deepEqual(await run({ resource: "playlist", operation: "get", playlistId: "p1" }), {
      port: "out",
      data: { items: [{ id: "p1" }] },
    });
    assert.deepEqual(
      await run({
        resource: "playlist",
        operation: "listByChannel",
        channelId: "c1",
        maxResults: 10,
      }),
      { port: "out", data: { items: [{ id: "p2" }], nextPageToken: "n" } },
    );
    assert.deepEqual(
      await run({ resource: "search", operation: "list", query: "test", maxResults: 10 }),
      { port: "out", data: { items: [{ id: { videoId: "s1" } }] } },
    );

    assert.equal(urlOf(calls[0]).pathname, "/youtube/v3/videos");
    assert.equal(urlOf(calls[1]).pathname, "/youtube/v3/channels");
    assert.equal(urlOf(calls[2]).pathname, "/youtube/v3/playlists");
    assert.equal(urlOf(calls[3]).searchParams.get("channelId"), "c1");
    assert.equal(urlOf(calls[4]).pathname, "/youtube/v3/search");
    assert.equal(urlOf(calls[4]).searchParams.get("q"), "test");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await callYouTube(access, { method: "GET", path: "/videos" }, options);
    assert.equal(result, null);
  });

  it("maps YouTube error shapes and status hints", async () => {
    mockFetch([
      {
        status: 400,
        body: { error: { message: "Bad Request", errors: [{ message: "Bad Request" }] } },
      },
    ]);
    await assert.rejects(run({ resource: "search", operation: "list", query: "x" }), /Bad Request/);

    mockFetch([{ status: 403, body: { error: { message: "quotaExceeded" } } }]);
    await assert.rejects(
      run({ resource: "video", operation: "get", videoId: "v1" }),
      /quotaExceeded.*quota may be exhausted/,
    );

    mockFetch([{ status: 404, body: { error: { message: "Not Found" } } }]);
    await assert.rejects(
      run({ resource: "video", operation: "get", videoId: "missing" }),
      /Not Found.*did not find the requested resource/,
    );

    mockFetch([{ status: 429, body: { error: { message: "Rate limit exceeded" } } }]);
    await assert.rejects(
      run({ resource: "search", operation: "list", query: "x" }),
      /rate limit reached/i,
    );
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([{ status: 401, body: { error: { message: "Invalid Credentials" } } }]);
    await assert.rejects(
      callYouTube(access, { method: "GET", path: "/channels" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /yt-secret-token/);
        assert.match(message, /did not accept the access token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "video", operation: "get", videoId: "v1" }, null),
      /needs a YouTube access token credential/,
    );
  });
});

describe("youtube error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = youtubeErrorOf("GET /videos", 403, { error: { message: "Forbidden" } });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /yt-secret-token/);
    assert.equal(error.status, 403);
  });
});

describe("youtube field visibility", () => {
  const rulesOf = (key: "channelId" | "maxResults" | "pageToken") => {
    const meta = youtubeConfig.shape[key].meta() as {
      showWhen?: { resource: string[]; operation: string[] }[];
    };
    return meta.showWhen ?? [];
  };
  const shownFor = (key: "channelId" | "maxResults" | "pageToken", resource: string, op: string) =>
    rulesOf(key).some((rule) => rule.resource.includes(resource) && rule.operation.includes(op));

  it("hides Channel ID from playlist get, which does not use it", () => {
    assert.equal(shownFor("channelId", "playlist", "get"), false);
    assert.equal(shownFor("channelId", "playlist", "listByChannel"), true);
    assert.equal(shownFor("channelId", "channel", "get"), true);
  });

  it("shows Max Results and Page Token for playlist list by channel", () => {
    for (const key of ["maxResults", "pageToken"] as const) {
      assert.equal(shownFor(key, "playlist", "listByChannel"), true);
      assert.equal(shownFor(key, "search", "list"), true);
      assert.equal(shownFor(key, "playlist", "get"), false);
    }
  });
});
