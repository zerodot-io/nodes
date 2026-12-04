// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { buildUrl, callImmich, IMMICH_CREDENTIAL, immichAccess, immichErrorOf } from "./api";
import { immichConfig } from "./config";
import { immichCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "https://photos.example.com", apiKey: "immich-secret-key" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: IMMICH_CREDENTIAL,
  data: { baseUrl: "https://photos.example.com", apiKey: "immich-secret-key" },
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

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("immich.api");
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

describe("immich config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(immichConfig.safeParse({ resource: "asset", operation: "getMe" }).success, false);
    assert.equal(immichConfig.safeParse({ resource: "user", operation: "getMe" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["immich.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["immich.credential"],
    );
  });
});

describe("immich credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => immichAccess(null), /needs an Immich API key credential/);
    assert.throws(
      () => immichAccess({ type: IMMICH_CREDENTIAL, data: { baseUrl: " ", apiKey: "k" } }),
      /no "baseUrl"/,
    );
    assert.throws(
      () =>
        immichAccess({
          type: IMMICH_CREDENTIAL,
          data: { baseUrl: "https://photos.example.com", apiKey: " " },
        }),
      /no "apiKey"/,
    );
  });

  it("normalizes the base URL", () => {
    const result = immichAccess({
      type: IMMICH_CREDENTIAL,
      data: { baseUrl: "https://photos.example.com///", apiKey: "k" },
    });
    assert.equal(result.baseUrl, "https://photos.example.com");
  });

  it("tests the key with the current user endpoint", async () => {
    const calls = mockFetch([{ body: { id: "u1", name: "Admin" } }]);
    await immichCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).href, "https://photos.example.com/api/users/me");
    assert.equal(headersOf(calls[0])["x-api-key"], "immich-secret-key");
  });

  it("fails the test with the Immich message", async () => {
    mockFetch([{ status: 401, body: { message: "Invalid API key" } }]);
    await assert.rejects(
      Promise.resolve(immichCredential.test?.(credential as never)),
      /Invalid API key.*did not accept the API key/,
    );
  });
});

describe("immich requests", () => {
  it("gets an asset", () => {
    const request = buildRequest(
      immichConfig.parse({ resource: "asset", operation: "get", assetId: "asset-1" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/assets/asset-1" });
  });

  it("gets all assets", () => {
    const request = buildRequest(
      immichConfig.parse({ resource: "asset", operation: "getAll", size: 10, page: 2 }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/search/metadata",
      body: { size: 10, page: 2 },
    });
  });

  it("searches assets", () => {
    const request = buildRequest(
      immichConfig.parse({
        resource: "asset",
        operation: "search",
        query: "sunset",
        size: 25,
        page: 1,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/search/smart",
      body: { query: "sunset", size: 25, page: 1 },
    });
  });

  it("gets all albums", () => {
    const request = buildRequest(immichConfig.parse({ resource: "album", operation: "getAll" }));
    assert.deepEqual(request, { method: "GET", path: "/api/albums" });
  });

  it("gets an album", () => {
    const request = buildRequest(
      immichConfig.parse({ resource: "album", operation: "get", albumId: "album-1" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/albums/album-1" });
  });

  it("gets the current user", () => {
    const request = buildRequest(immichConfig.parse({ resource: "user", operation: "getMe" }));
    assert.deepEqual(request, { method: "GET", path: "/api/users/me" });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      immichConfig.parse({ resource: "asset", operation: "get", assetId: "a/b" }),
    );
    assert.equal(request.path, "/api/assets/a%2Fb");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(immichConfig.parse({ resource: "asset", operation: "get" })),
      /needs "assetId"/,
    );
    assert.throws(
      () => buildRequest(immichConfig.parse({ resource: "asset", operation: "search" })),
      /needs "query"/,
    );
    assert.throws(
      () => buildRequest(immichConfig.parse({ resource: "album", operation: "get" })),
      /needs "albumId"/,
    );
  });
});

describe("immich network calls", () => {
  it("sends x-api-key auth and JSON body", async () => {
    const calls = mockFetch([{ body: { assets: { items: [] } } }]);
    const result = await run({ resource: "asset", operation: "getAll", size: 25, page: 1 });
    assert.equal(calls[0]?.url, "https://photos.example.com/api/search/metadata");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0])["x-api-key"], "immich-secret-key");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { size: 25, page: 1 });
    assert.deepEqual(result, { port: "out", data: { assets: { items: [] } } });
  });

  it("runs get, search, album and user operations", async () => {
    const calls = mockFetch([
      { body: { id: "a1", originalFileName: "photo.jpg" } },
      { body: { assets: { items: [{ id: "a2" }] } } },
      { body: [{ id: "al1", albumName: "Trip" }] },
      { body: { id: "al1", albumName: "Trip", assets: [] } },
      { body: { id: "u1", email: "admin@example.com" } },
    ]);

    assert.deepEqual(await run({ resource: "asset", operation: "get", assetId: "a1" }), {
      port: "out",
      data: { id: "a1", originalFileName: "photo.jpg" },
    });
    assert.deepEqual(
      await run({ resource: "asset", operation: "search", query: "beach", size: 25, page: 1 }),
      { port: "out", data: { assets: { items: [{ id: "a2" }] } } },
    );
    assert.deepEqual(await run({ resource: "album", operation: "getAll" }), {
      port: "out",
      data: { value: [{ id: "al1", albumName: "Trip" }] },
    });
    assert.deepEqual(await run({ resource: "album", operation: "get", albumId: "al1" }), {
      port: "out",
      data: { id: "al1", albumName: "Trip", assets: [] },
    });
    assert.deepEqual(await run({ resource: "user", operation: "getMe" }), {
      port: "out",
      data: { id: "u1", email: "admin@example.com" },
    });

    assert.equal(urlOf(calls[0]).pathname, "/api/assets/a1");
    assert.equal(urlOf(calls[1]).pathname, "/api/search/smart");
    assert.deepEqual(bodyOf(calls[1]), { query: "beach", size: 25, page: 1 });
    assert.equal(urlOf(calls[2]).pathname, "/api/albums");
    assert.equal(urlOf(calls[3]).pathname, "/api/albums/al1");
    assert.equal(urlOf(calls[4]).pathname, "/api/users/me");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "album", operation: "getAll" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Immich error shapes and status hints", async () => {
    mockFetch([{ status: 400, body: { message: "Bad request", error: "Bad Request" } }]);
    await assert.rejects(
      run({ resource: "asset", operation: "get", assetId: "a1" }),
      /Bad request/,
    );

    mockFetch([{ status: 403, body: { message: "Missing permission" } }]);
    await assert.rejects(
      run({ resource: "asset", operation: "get", assetId: "a1" }),
      /Missing permission.*may lack the required permission/,
    );

    mockFetch([{ status: 404, body: { message: "Not found" } }]);
    await assert.rejects(
      run({ resource: "asset", operation: "get", assetId: "missing" }),
      /Not found.*could not find the requested resource/,
    );
  });

  it("never leaks the API key in errors", async () => {
    mockFetch([{ status: 401, body: { message: "Invalid API key" } }]);
    await assert.rejects(
      callImmich(access, { method: "GET", path: "/api/users/me" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /immich-secret-key/);
        assert.match(message, /did not accept the API key/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "user", operation: "getMe" }, null),
      /needs an Immich API key credential/,
    );
  });
});

describe("immich URLs and answers", () => {
  it("keeps a sub-path in the base URL", () => {
    assert.equal(
      buildUrl("https://host.example.com/immich", "/api/albums", { size: 2 }),
      "https://host.example.com/immich/api/albums?size=2",
    );
    assert.equal(
      buildUrl("https://host.example.com/immich/", "/api/users/me"),
      "https://host.example.com/immich/api/users/me",
    );
  });

  it("fails for a 2xx answer that is not JSON", async () => {
    mockFetch([{ status: 200, text: "<html>proxy login</html>" }]);
    await assert.rejects(
      callImmich(access, { method: "GET", path: "/api/albums" }, options),
      /returned a response that is not JSON \(200\)/,
    );
  });
});

describe("immich error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = immichErrorOf("GET /api/users/me", 403, { message: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /immich-secret-key/);
    assert.equal(error.status, 403);
  });
});

describe("immich pasted addresses", () => {
  it("removes a final /api", () => {
    const base = (baseUrl: string) =>
      immichAccess({ type: IMMICH_CREDENTIAL, data: { baseUrl, apiKey: "k" } }).baseUrl;
    assert.equal(base("https://photos.example.com/api/"), "https://photos.example.com");
    assert.equal(base("https://host.example.com/immich/api"), "https://host.example.com/immich");
  });
});
