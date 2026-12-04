// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callKarakeep, KARAKEEP_CREDENTIAL, karakeepAccess, karakeepErrorOf } from "./api";
import { karakeepConfig } from "./config";
import { karakeepCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest, parseTagsInput } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "https://keep.example.com/api/v1", apiKey: "kk-secret-key" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: KARAKEEP_CREDENTIAL,
  data: { baseUrl: "https://keep.example.com/api/v1", apiKey: "kk-secret-key" },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; text?: string };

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
  const definition = def("karakeep.api");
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

describe("karakeep config", () => {
  it("ignores a saved tagId that is no longer a field", () => {
    const parsed = karakeepConfig.parse({
      resource: "bookmark",
      operation: "list",
      tagId: "t1",
    });
    assert.equal("tagId" in parsed, false);
  });

  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      karakeepConfig.safeParse({ resource: "bookmark", operation: "unknown" }).success,
      false,
    );
    assert.equal(karakeepConfig.safeParse({ resource: "list", operation: "list" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["karakeep.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["karakeep.api"],
    );
  });

  it("requires fields for create and search", () => {
    assert.equal(
      karakeepConfig.safeParse({
        resource: "bookmark",
        operation: "create",
        bookmarkType: "link",
      }).success,
      false,
    );
    assert.equal(
      karakeepConfig.safeParse({
        resource: "bookmark",
        operation: "create",
        bookmarkType: "text",
      }).success,
      false,
    );
    assert.equal(
      karakeepConfig.safeParse({ resource: "bookmark", operation: "search" }).success,
      false,
    );
  });
});

describe("karakeep credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => karakeepAccess(null), /needs a Karakeep credential/);
    assert.throws(
      () => karakeepAccess({ type: KARAKEEP_CREDENTIAL, data: { baseUrl: " ", apiKey: "x" } }),
      /no "baseUrl"/,
    );
    assert.throws(
      () =>
        karakeepAccess({
          type: KARAKEEP_CREDENTIAL,
          data: { baseUrl: "https://keep.example.com/api/v1", apiKey: " " },
        }),
      /no "apiKey"/,
    );
  });

  it("tests the key with the current user endpoint", async () => {
    const calls = mockFetch([{ body: { id: "u1", email: "a@example.com" } }]);
    await karakeepCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/v1/users/me");
    assert.equal(headersOf(calls[0]).authorization, "Bearer kk-secret-key");
  });

  it("fails the test with the Karakeep message", async () => {
    mockFetch([{ status: 401, body: { message: "Invalid API key" } }]);
    await assert.rejects(
      Promise.resolve(karakeepCredential.test?.(credential as never)),
      /Invalid API key.*did not accept the API key/,
    );
  });
});

describe("karakeep requests", () => {
  it("builds bookmark list and search requests", () => {
    assert.deepEqual(
      buildRequest(
        karakeepConfig.parse({
          resource: "bookmark",
          operation: "list",
          archived: false,
          favourited: true,
          sortOrder: "asc",
          limit: 10,
          cursor: "c1",
          includeContent: true,
        }),
      ),
      {
        method: "GET",
        path: "/bookmarks",
        query: {
          archived: false,
          favourited: true,
          sortOrder: "asc",
          limit: 10,
          cursor: "c1",
          includeContent: true,
        },
      },
    );

    assert.deepEqual(
      buildRequest(
        karakeepConfig.parse({
          resource: "bookmark",
          operation: "search",
          q: "docs",
          searchMode: "fts",
          sortOrder: "desc",
          limit: 5,
        }),
      ),
      {
        method: "GET",
        path: "/bookmarks/search",
        query: { q: "docs", searchMode: "fts", sortOrder: "desc", limit: 5 },
      },
    );
  });

  it("builds bookmark get/create/delete requests", () => {
    assert.deepEqual(
      buildRequest(
        karakeepConfig.parse({
          resource: "bookmark",
          operation: "get",
          bookmarkId: "b1",
          includeContent: true,
        }),
      ),
      { method: "GET", path: "/bookmarks/b1", query: { includeContent: true } },
    );

    assert.deepEqual(
      buildRequest(
        karakeepConfig.parse({
          resource: "bookmark",
          operation: "create",
          bookmarkType: "link",
          url: "https://example.com",
          title: "Example",
          note: "A note",
        }),
      ),
      {
        method: "POST",
        path: "/bookmarks",
        body: { type: "link", url: "https://example.com", title: "Example", note: "A note" },
      },
    );

    assert.deepEqual(
      buildRequest(
        karakeepConfig.parse({
          resource: "bookmark",
          operation: "create",
          bookmarkType: "text",
          text: "Remember this",
          sourceUrl: "https://source.example.com",
        }),
      ),
      {
        method: "POST",
        path: "/bookmarks",
        body: { type: "text", text: "Remember this", sourceUrl: "https://source.example.com" },
      },
    );

    assert.deepEqual(
      buildRequest(
        karakeepConfig.parse({ resource: "bookmark", operation: "delete", bookmarkId: "b1" }),
      ),
      { method: "DELETE", path: "/bookmarks/b1" },
    );
  });

  it("builds list and tag requests", () => {
    assert.deepEqual(buildRequest(karakeepConfig.parse({ resource: "list", operation: "list" })), {
      method: "GET",
      path: "/lists",
    });

    assert.deepEqual(
      buildRequest(
        karakeepConfig.parse({
          resource: "list",
          operation: "create",
          name: "Reading",
          icon: "book",
          description: "To read",
          listType: "smart",
          query: "is:fav",
        }),
      ),
      {
        method: "POST",
        path: "/lists",
        body: {
          name: "Reading",
          icon: "book",
          description: "To read",
          type: "smart",
          query: "is:fav",
        },
      },
    );

    assert.deepEqual(
      buildRequest(
        karakeepConfig.parse({
          resource: "list",
          operation: "getBookmarks",
          listId: "l1",
          limit: 20,
          cursor: "c2",
        }),
      ),
      { method: "GET", path: "/lists/l1/bookmarks", query: { limit: 20, cursor: "c2" } },
    );

    assert.deepEqual(
      buildRequest(
        karakeepConfig.parse({
          resource: "list",
          operation: "addBookmark",
          listId: "l1",
          bookmarkId: "b1",
        }),
      ),
      { method: "PUT", path: "/lists/l1/bookmarks/b1" },
    );

    assert.deepEqual(
      buildRequest(
        karakeepConfig.parse({
          resource: "tag",
          operation: "attachToBookmark",
          bookmarkId: "b1",
          tagsInput: "news, id:t1",
        }),
      ),
      {
        method: "POST",
        path: "/bookmarks/b1/tags",
        body: { tags: [{ tagName: "news" }, { tagId: "t1" }] },
      },
    );
  });

  it("encodes path params", () => {
    const request = buildRequest(
      karakeepConfig.parse({
        resource: "bookmark",
        operation: "get",
        bookmarkId: "a/b c",
      }),
    );
    assert.equal(request.path, "/bookmarks/a%2Fb%20c");
  });

  it("parses tag input", () => {
    assert.deepEqual(parseTagsInput("alpha\nid:t2, beta", "tag.attachToBookmark"), [
      { tagName: "alpha" },
      { tagId: "t2" },
      { tagName: "beta" },
    ]);
    assert.throws(() => parseTagsInput("  ,\n ", "tag.attachToBookmark"), /at least one tag/);
  });
});

describe("karakeep network calls", () => {
  it("sends Bearer auth and JSON body", async () => {
    const calls = mockFetch([{ status: 201, body: { id: "b1", content: { type: "link" } } }]);
    const result = await run({
      resource: "bookmark",
      operation: "create",
      bookmarkType: "link",
      url: "https://example.com",
    });

    assert.equal(calls[0]?.url, "https://keep.example.com/api/v1/bookmarks");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer kk-secret-key");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { type: "link", url: "https://example.com" });
    assert.deepEqual(result, { port: "out", data: { id: "b1", content: { type: "link" } } });
  });

  it("treats 200 create responses as success", async () => {
    mockFetch([{ status: 200, body: { id: "b-existing" } }]);
    const result = await run({
      resource: "bookmark",
      operation: "create",
      bookmarkType: "link",
      url: "https://example.com",
    });
    assert.deepEqual(result, { port: "out", data: { id: "b-existing" } });
  });

  it("paginates bookmark lists with cursor", async () => {
    const calls = mockFetch([
      { body: { bookmarks: [{ id: "b1" }], nextCursor: "c2" } },
      { body: { bookmarks: [{ id: "b2" }], nextCursor: null } },
    ]);
    const result = await run({ resource: "bookmark", operation: "list", returnAll: true });

    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[0]).searchParams.get("cursor"), null);
    assert.equal(urlOf(calls[1]).searchParams.get("cursor"), "c2");
    assert.deepEqual(result, {
      port: "out",
      data: { bookmarks: [{ id: "b1" }, { id: "b2" }], nextCursor: null },
    });
  });

  it("returns nextCursor when not returning all pages", async () => {
    mockFetch([{ body: { bookmarks: [{ id: "b1" }], nextCursor: "c2" } }]);
    const result = await run({
      resource: "bookmark",
      operation: "list",
      returnAll: false,
      limit: 1,
    });
    assert.deepEqual(result, {
      port: "out",
      data: { bookmarks: [{ id: "b1" }], nextCursor: "c2" },
    });
  });

  it("reads every page when Return All is off and Limit is empty", async () => {
    const calls = mockFetch([
      { body: { bookmarks: [{ id: "b1" }], nextCursor: "c2" } },
      { body: { bookmarks: [{ id: "b2" }], nextCursor: null } },
    ]);
    const result = await run({ resource: "bookmark", operation: "list", returnAll: false });

    assert.equal(calls.length, 2);
    assert.deepEqual(result, {
      port: "out",
      data: { bookmarks: [{ id: "b1" }, { id: "b2" }], nextCursor: null },
    });
  });

  it("asks only for the missing items after a short page, so none is skipped", async () => {
    const calls = mockFetch([
      { body: { bookmarks: [{ id: "b1" }], nextCursor: "c2" } },
      { body: { bookmarks: [{ id: "b2" }], nextCursor: "c3" } },
    ]);
    const result = await run({
      resource: "bookmark",
      operation: "list",
      returnAll: false,
      limit: 2,
    });

    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[1]).searchParams.get("limit"), "1");
    assert.deepEqual(result, {
      port: "out",
      data: { bookmarks: [{ id: "b1" }, { id: "b2" }], nextCursor: "c3" },
    });
  });

  it("fails when a 2xx answer is not JSON", async () => {
    mockFetch([{ status: 200, text: "<html>ok</html>" }]);
    await assert.rejects(
      run({ resource: "bookmark", operation: "get", bookmarkId: "b1" }),
      /not JSON/,
    );
  });

  it("lists tags with cursor pagination", async () => {
    const calls = mockFetch([
      { body: { tags: [{ id: "t1" }], nextCursor: "n2" } },
      { body: { tags: [{ id: "t2" }], nextCursor: null } },
    ]);
    const result = await run({ resource: "tag", operation: "list", returnAll: true });
    assert.equal(urlOf(calls[1]).searchParams.get("cursor"), "n2");
    assert.deepEqual(result, {
      port: "out",
      data: { tags: [{ id: "t1" }, { id: "t2" }], nextCursor: null },
    });
  });

  it("returns success for empty responses", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "bookmark", operation: "delete", bookmarkId: "b1" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Karakeep errors and 429 hint", async () => {
    mockFetch([{ status: 429, body: { code: "RATE_LIMIT", message: "retry after 30s" } }]);
    await assert.rejects(
      run({ resource: "bookmark", operation: "list" }),
      /retry after 30s.*rate-limited/i,
    );
  });

  it("never leaks the API key in errors", async () => {
    mockFetch([{ status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(
      callKarakeep(access, { method: "GET", path: "/users/me" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /kk-secret-key/);
        assert.match(message, /did not accept the API key/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "bookmark", operation: "get", bookmarkId: "b1" }, null),
      /needs a Karakeep credential/,
    );
  });
});

describe("karakeep error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = karakeepErrorOf("GET /users/me", 403, { message: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /kk-secret-key/);
    assert.equal(error.status, 403);
  });
});
