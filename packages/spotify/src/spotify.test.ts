// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callSpotify, SPOTIFY_CREDENTIAL, spotifyAccess, spotifyErrorOf } from "./api";
import { spotifyConfig } from "./config";
import { spotifyCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { accessToken: "spotify-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: SPOTIFY_CREDENTIAL,
  data: { accessToken: "spotify-secret-token" },
};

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
  const definition = def("spotify.api");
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

describe("spotify config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(spotifyConfig.safeParse({ resource: "track", operation: "list" }).success, false);
    assert.equal(spotifyConfig.safeParse({ resource: "search", operation: "list" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["spotify.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["spotify.accessToken"],
    );
  });
});

describe("spotify credential", () => {
  it("needs the right type and a token", () => {
    assert.throws(() => spotifyAccess(null), /needs a Spotify access token credential/);
    assert.throws(
      () => spotifyAccess({ type: SPOTIFY_CREDENTIAL, data: { accessToken: " " } }),
      /no "accessToken"/,
    );
  });

  it("tests the token with the current user endpoint", async () => {
    const calls = mockFetch([{ body: { id: "user1", display_name: "User" } }]);
    await spotifyCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v1/me");
    assert.equal(headersOf(calls[0]).authorization, "Bearer spotify-secret-token");
  });

  it("fails the test with the Spotify message", async () => {
    mockFetch([{ status: 401, body: { error: { status: 401, message: "Invalid access token" } } }]);
    await assert.rejects(
      Promise.resolve(spotifyCredential.test?.(credential as never)),
      /Invalid access token.*did not accept the access token/,
    );
  });
});

describe("spotify requests", () => {
  it("searches the catalog", () => {
    const request = buildRequest(
      spotifyConfig.parse({
        resource: "search",
        operation: "list",
        query: "daft punk",
        type: "track",
        limit: 20,
        offset: 0,
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/search",
      query: { q: "daft punk", type: "track", limit: 20, offset: 0 },
    });
  });

  it("gets a track", () => {
    const request = buildRequest(
      spotifyConfig.parse({ resource: "track", operation: "get", trackId: "track123" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/tracks/track123" });
  });

  it("gets an artist", () => {
    const request = buildRequest(
      spotifyConfig.parse({ resource: "artist", operation: "get", artistId: "artist123" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/artists/artist123" });
  });

  it("gets an album", () => {
    const request = buildRequest(
      spotifyConfig.parse({ resource: "album", operation: "get", albumId: "album123" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/albums/album123" });
  });

  it("gets a playlist", () => {
    const request = buildRequest(
      spotifyConfig.parse({ resource: "playlist", operation: "get", playlistId: "playlist123" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/playlists/playlist123" });
  });

  it("gets the current user", () => {
    const request = buildRequest(spotifyConfig.parse({ resource: "user", operation: "getMe" }));
    assert.deepEqual(request, { method: "GET", path: "/me" });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      spotifyConfig.parse({ resource: "track", operation: "get", trackId: "a/b" }),
    );
    assert.equal(request.path, "/tracks/a%2Fb");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(spotifyConfig.parse({ resource: "search", operation: "list" })),
      /needs "query"/,
    );
    assert.throws(
      () => buildRequest(spotifyConfig.parse({ resource: "track", operation: "get" })),
      /needs "trackId"/,
    );
    assert.throws(
      () => buildRequest(spotifyConfig.parse({ resource: "artist", operation: "get" })),
      /needs "artistId"/,
    );
    assert.throws(
      () => buildRequest(spotifyConfig.parse({ resource: "album", operation: "get" })),
      /needs "albumId"/,
    );
    assert.throws(
      () => buildRequest(spotifyConfig.parse({ resource: "playlist", operation: "get" })),
      /needs "playlistId"/,
    );
  });
});

describe("spotify network calls", () => {
  it("sends bearer auth and builds the search URL", async () => {
    const calls = mockFetch([{ body: { tracks: { items: [] } } }]);
    const result = await run({
      resource: "search",
      operation: "list",
      query: "daft punk",
      type: "track",
      limit: 10,
      offset: 5,
    });
    assert.equal(
      urlOf(calls[0]).origin + urlOf(calls[0]).pathname,
      "https://api.spotify.com/v1/search",
    );
    assert.equal(urlOf(calls[0]).searchParams.get("q"), "daft punk");
    assert.equal(urlOf(calls[0]).searchParams.get("type"), "track");
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "10");
    assert.equal(urlOf(calls[0]).searchParams.get("offset"), "5");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0]).authorization, "Bearer spotify-secret-token");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.equal(headersOf(calls[0])["user-agent"], "zerodot");
    assert.deepEqual(result, { port: "out", data: { tracks: { items: [] } } });
  });

  it("runs get operations", async () => {
    const calls = mockFetch([
      { body: { id: "t1", name: "Track" } },
      { body: { id: "ar1", name: "Artist" } },
      { body: { id: "al1", name: "Album" } },
      { body: { id: "p1", name: "Playlist" } },
      { body: { id: "u1", display_name: "Me" } },
    ]);

    assert.deepEqual(await run({ resource: "track", operation: "get", trackId: "t1" }), {
      port: "out",
      data: { id: "t1", name: "Track" },
    });
    assert.deepEqual(await run({ resource: "artist", operation: "get", artistId: "ar1" }), {
      port: "out",
      data: { id: "ar1", name: "Artist" },
    });
    assert.deepEqual(await run({ resource: "album", operation: "get", albumId: "al1" }), {
      port: "out",
      data: { id: "al1", name: "Album" },
    });
    assert.deepEqual(await run({ resource: "playlist", operation: "get", playlistId: "p1" }), {
      port: "out",
      data: { id: "p1", name: "Playlist" },
    });
    assert.deepEqual(await run({ resource: "user", operation: "getMe" }), {
      port: "out",
      data: { id: "u1", display_name: "Me" },
    });

    assert.equal(urlOf(calls[0]).pathname, "/v1/tracks/t1");
    assert.equal(urlOf(calls[1]).pathname, "/v1/artists/ar1");
    assert.equal(urlOf(calls[2]).pathname, "/v1/albums/al1");
    assert.equal(urlOf(calls[3]).pathname, "/v1/playlists/p1");
    assert.equal(urlOf(calls[4]).pathname, "/v1/me");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "user", operation: "getMe" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Spotify error shapes and status hints", async () => {
    mockFetch([{ status: 400, body: { error: { status: 400, message: "Bad request" } } }]);
    await assert.rejects(
      run({ resource: "track", operation: "get", trackId: "bad" }),
      /Bad request/,
    );

    mockFetch([{ status: 403, body: { error: { status: 403, message: "Forbidden" } } }]);
    await assert.rejects(
      run({ resource: "user", operation: "getMe" }),
      /Forbidden.*may lack the required scope/,
    );

    mockFetch([{ status: 429, body: { error: { status: 429, message: "Rate limit exceeded" } } }]);
    await assert.rejects(
      run({ resource: "search", operation: "list", query: "x" }),
      /rate limit reached/i,
    );
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([{ status: 401, body: { error: { status: 401, message: "Invalid access token" } } }]);
    await assert.rejects(
      callSpotify(access, { method: "GET", path: "/me" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /spotify-secret-token/);
        assert.match(message, /did not accept the access token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "user", operation: "getMe" }, null),
      /needs a Spotify access token credential/,
    );
  });
});

describe("spotify error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = spotifyErrorOf("GET /me", 403, { error: { message: "Forbidden" } });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /spotify-secret-token/);
    assert.equal(error.status, 403);
  });
});
