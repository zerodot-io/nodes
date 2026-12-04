// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  callMeilisearch,
  MEILISEARCH_CREDENTIAL,
  meilisearchAccess,
  meilisearchErrorOf,
} from "./api";
import { meilisearchConfig } from "./config";
import { meilisearchCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "http://localhost:7700", apiKey: "secret-api-key" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: MEILISEARCH_CREDENTIAL,
  data: { baseUrl: "http://localhost:7700", apiKey: "secret-api-key" },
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
  const definition = def("meilisearch.api");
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

describe("meilisearch config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      meilisearchConfig.safeParse({ resource: "tasks", operation: "search" }).success,
      false,
    );
    assert.equal(
      meilisearchConfig.safeParse({
        resource: "documents",
        operation: "search",
        indexUid: "movies",
      }).success,
      true,
    );
  });

  it("requires fields for operations", () => {
    assert.equal(
      meilisearchConfig.safeParse({ resource: "documents", operation: "search" }).success,
      false,
    );
    assert.equal(
      meilisearchConfig.safeParse({
        resource: "documents",
        operation: "addOrReplaceDocuments",
        indexUid: "movies",
      }).success,
      false,
    );
    assert.equal(
      meilisearchConfig.safeParse({
        resource: "documents",
        operation: "getDocument",
        indexUid: "m",
      }).success,
      false,
    );
    assert.equal(
      meilisearchConfig.safeParse({ resource: "indexes", operation: "createIndex" }).success,
      false,
    );
    assert.equal(
      meilisearchConfig.safeParse({ resource: "tasks", operation: "getTask" }).success,
      false,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["meilisearch.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["meilisearch.api"],
    );
  });
});

describe("meilisearch credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => meilisearchAccess(null), /needs a Meilisearch credential/);
    assert.throws(
      () =>
        meilisearchAccess({
          type: MEILISEARCH_CREDENTIAL,
          data: { baseUrl: "http://localhost:7700", apiKey: "" },
        }),
      /no "apiKey"/,
    );
    assert.throws(
      () =>
        meilisearchAccess({
          type: MEILISEARCH_CREDENTIAL,
          data: { baseUrl: "", apiKey: "secret" },
        }),
      /no "baseUrl"/,
    );
  });

  it("normalizes the base URL", () => {
    const resolved = meilisearchAccess({
      type: MEILISEARCH_CREDENTIAL,
      data: { baseUrl: "http://localhost:7700/", apiKey: "secret" },
    });
    assert.equal(resolved.baseUrl, "http://localhost:7700");
  });

  it("tests the credential by getting the version", async () => {
    const calls = mockFetch([{ body: { pkgVersion: "1.8.0" } }]);
    await meilisearchCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/version");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0]).authorization, "Bearer secret-api-key");
  });

  it("fails the test with the Meilisearch message", async () => {
    mockFetch([
      {
        status: 401,
        body: {
          message: "The provided API key is invalid.",
          code: "invalid_api_key",
          type: "auth",
          link: "https://docs.meilisearch.com/errors#invalid_api_key",
        },
      },
    ]);
    await assert.rejects(
      Promise.resolve(meilisearchCredential.test?.(credential as never)),
      /invalid.*did not accept the API key.*invalid_api_key/i,
    );
  });
});

describe("meilisearch requests", () => {
  it("builds search requests", () => {
    assert.deepEqual(
      buildRequest(
        meilisearchConfig.parse({
          resource: "documents",
          operation: "search",
          indexUid: "movies",
          q: "batman",
          limit: 5,
          offset: 10,
          filter: "year > 2000",
          sort: ["year:desc"],
        }),
      ),
      {
        method: "POST",
        path: "/indexes/movies/search",
        body: { q: "batman", limit: 5, offset: 10, filter: "year > 2000", sort: ["year:desc"] },
      },
    );
  });

  it("builds document write requests", () => {
    const documents = [{ id: 1, title: "Batman" }];
    assert.deepEqual(
      buildRequest(
        meilisearchConfig.parse({
          resource: "documents",
          operation: "addOrReplaceDocuments",
          indexUid: "movies",
          documents,
          primaryKey: "id",
        }),
      ),
      {
        method: "POST",
        path: "/indexes/movies/documents",
        query: { primaryKey: "id" },
        body: documents,
      },
    );
    assert.deepEqual(
      buildRequest(
        meilisearchConfig.parse({
          resource: "documents",
          operation: "addOrUpdateDocuments",
          indexUid: "movies",
          documents,
        }),
      ),
      {
        method: "PUT",
        path: "/indexes/movies/documents",
        query: undefined,
        body: documents,
      },
    );
  });

  it("builds document read and delete requests", () => {
    assert.deepEqual(
      buildRequest(
        meilisearchConfig.parse({
          resource: "documents",
          operation: "getDocument",
          indexUid: "movies",
          documentId: 1,
        }),
      ),
      { method: "GET", path: "/indexes/movies/documents/1" },
    );
    assert.deepEqual(
      buildRequest(
        meilisearchConfig.parse({
          resource: "documents",
          operation: "deleteDocument",
          indexUid: "movies",
          documentId: "abc",
        }),
      ),
      { method: "DELETE", path: "/indexes/movies/documents/abc" },
    );
  });

  it("builds index and task requests", () => {
    assert.deepEqual(
      buildRequest(
        meilisearchConfig.parse({
          resource: "indexes",
          operation: "createIndex",
          uid: "movies",
          primaryKey: "id",
        }),
      ),
      { method: "POST", path: "/indexes", body: { uid: "movies", primaryKey: "id" } },
    );
    assert.deepEqual(
      buildRequest(
        meilisearchConfig.parse({ resource: "tasks", operation: "getTask", taskUid: 42 }),
      ),
      { method: "GET", path: "/tasks/42" },
    );
  });
});

describe("meilisearch network calls", () => {
  it("searches documents", async () => {
    const calls = mockFetch([{ body: { hits: [{ id: 1 }], estimatedTotalHits: 1 } }]);
    const result = await run({
      resource: "documents",
      operation: "search",
      indexUid: "movies",
      q: "batman",
      limit: 5,
    });

    assert.equal(urlOf(calls[0]).toString(), "http://localhost:7700/indexes/movies/search");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer secret-api-key");
    assert.deepEqual(bodyOf(calls[0]), { q: "batman", limit: 5 });
    assert.deepEqual(result, { port: "out", data: { hits: [{ id: 1 }], estimatedTotalHits: 1 } });
  });

  it("runs write and task operations", async () => {
    const task = {
      taskUid: 1,
      indexUid: "movies",
      status: "enqueued",
      type: "documentAdditionOrUpdate",
    };
    const calls = mockFetch(
      [task, task, { taskUid: 2, status: "enqueued" }, task, { status: "succeeded", uid: 1 }].map(
        (body) => ({ body }),
      ),
    );

    assert.deepEqual(
      await run({
        resource: "documents",
        operation: "addOrReplaceDocuments",
        indexUid: "movies",
        documents: [{ id: 1 }],
      }),
      { port: "out", data: task },
    );
    assert.deepEqual(
      await run({
        resource: "documents",
        operation: "addOrUpdateDocuments",
        indexUid: "movies",
        documents: [{ id: 1 }],
        primaryKey: "id",
      }),
      { port: "out", data: task },
    );
    assert.deepEqual(
      await run({ resource: "indexes", operation: "createIndex", uid: "movies", primaryKey: "id" }),
      { port: "out", data: { taskUid: 2, status: "enqueued" } },
    );
    assert.deepEqual(
      await run({
        resource: "documents",
        operation: "deleteDocument",
        indexUid: "movies",
        documentId: 1,
      }),
      {
        port: "out",
        data: task,
      },
    );
    assert.deepEqual(await run({ resource: "tasks", operation: "getTask", taskUid: 1 }), {
      port: "out",
      data: { status: "succeeded", uid: 1 },
    });

    assert.equal(urlOf(calls[0]).pathname, "/indexes/movies/documents");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(calls[1]?.init.method, "PUT");
    assert.equal(urlOf(calls[1]).searchParams.get("primaryKey"), "id");
    assert.equal(urlOf(calls[2]).pathname, "/indexes");
    assert.deepEqual(bodyOf(calls[2]), { uid: "movies", primaryKey: "id" });
    assert.equal(calls[3]?.init.method, "DELETE");
    assert.equal(urlOf(calls[4]).pathname, "/tasks/1");
  });

  it("gets a document", async () => {
    const calls = mockFetch([{ body: { id: 1, title: "Batman" } }]);
    const result = await run({
      resource: "documents",
      operation: "getDocument",
      indexUid: "movies",
      documentId: 1,
    });
    assert.deepEqual(result, { port: "out", data: { id: 1, title: "Batman" } });
    assert.equal(urlOf(calls[0]).pathname, "/indexes/movies/documents/1");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({
      resource: "documents",
      operation: "deleteDocument",
      indexUid: "movies",
      documentId: 1,
    });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Meilisearch error shapes and status hints", async () => {
    mockFetch([
      {
        status: 404,
        body: {
          message: "Index `movies` not found.",
          code: "index_not_found",
          type: "invalid_request",
          link: "https://docs.meilisearch.com/errors#index_not_found",
        },
      },
    ]);
    await assert.rejects(
      run({ resource: "documents", operation: "search", indexUid: "movies" }),
      /Index `movies` not found\..*could not find the requested resource.*index_not_found/,
    );

    mockFetch([
      {
        status: 403,
        body: { message: "Forbidden", code: "invalid_api_key", type: "auth", link: "x" },
      },
    ]);
    await assert.rejects(
      run({ resource: "documents", operation: "search", indexUid: "movies" }),
      /Forbidden.*denied this action.*invalid_api_key/,
    );
  });

  it("never leaks the API key in errors", async () => {
    mockFetch([
      {
        status: 401,
        body: { message: "Invalid", code: "invalid_api_key", type: "auth", link: "x" },
      },
    ]);
    await assert.rejects(
      callMeilisearch(access, { method: "GET", path: "/version" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /secret-api-key/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "documents", operation: "search", indexUid: "movies" }, null),
      /needs a Meilisearch credential/,
    );
  });
});

describe("meilisearch error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = meilisearchErrorOf("GET /version", 401, {
      message: "The provided API key is invalid.",
      code: "invalid_api_key",
      type: "auth",
      link: "https://docs.meilisearch.com/errors#invalid_api_key",
    });
    assert.match(error.message, /invalid_api_key/);
    assert.match(error.message, /did not accept the API key/);
    assert.doesNotMatch(error.message, /secret-api-key/);
    assert.equal(error.status, 401);
    assert.equal(error.code, "invalid_api_key");
    assert.equal(error.type, "auth");
  });
});
