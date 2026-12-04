// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  callElasticsearch,
  ELASTICSEARCH_CREDENTIAL,
  elasticsearchAccess,
  elasticsearchErrorOf,
} from "./api";
import { elasticsearchConfig } from "./config";
import { elasticsearchCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };

const apiKeyCredential = {
  type: ELASTICSEARCH_CREDENTIAL,
  data: { baseUrl: "https://es.example.com:9200", authType: "apiKey", apiKey: "secret-api-key" },
};

const basicCredential = {
  type: ELASTICSEARCH_CREDENTIAL,
  data: {
    baseUrl: "https://es.example.com:9200",
    authType: "basic",
    username: "elastic",
    password: "secret-password",
  },
};

type Cred = { type: string; data: Record<string, unknown> };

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

const run = async (config: Record<string, unknown>, cred: Cred | null = apiKeyCredential) => {
  const definition = def("elasticsearch.api");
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

describe("elasticsearch config", () => {
  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["elasticsearch.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["elasticsearch.api"],
    );
  });

  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      elasticsearchConfig.safeParse({ resource: "index", operation: "search", index: "logs" })
        .success,
      false,
    );
    assert.equal(
      elasticsearchConfig.safeParse({
        resource: "document",
        operation: "search",
        index: "logs",
        query: '{"query":{"match_all":{}}}',
      }).success,
      true,
    );
  });

  it("requires fields for operations", () => {
    assert.equal(
      elasticsearchConfig.safeParse({ resource: "document", operation: "get", index: "logs" })
        .success,
      false,
    );
    assert.equal(
      elasticsearchConfig.safeParse({
        resource: "document",
        operation: "indexDocument",
        index: "logs",
      }).success,
      false,
    );
    assert.equal(
      elasticsearchConfig.safeParse({
        resource: "document",
        operation: "update",
        index: "logs",
        documentId: "1",
      }).success,
      false,
    );
  });
});

describe("elasticsearch credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => elasticsearchAccess(null), /needs an Elasticsearch credential/);
    assert.throws(
      () => elasticsearchAccess({ type: ELASTICSEARCH_CREDENTIAL, data: { baseUrl: "" } }),
      /no "baseUrl"/,
    );
    assert.throws(
      () =>
        elasticsearchAccess({
          type: ELASTICSEARCH_CREDENTIAL,
          data: { baseUrl: "https://es.example.com", authType: "apiKey" },
        }),
      /no "apiKey"/,
    );
    assert.throws(
      () =>
        elasticsearchAccess({
          type: ELASTICSEARCH_CREDENTIAL,
          data: { baseUrl: "https://es.example.com", authType: "basic", username: "elastic" },
        }),
      /no "password"/,
    );
  });

  it("builds api key and basic auth headers", () => {
    assert.equal(elasticsearchAccess(apiKeyCredential).authorization, "ApiKey secret-api-key");
    assert.equal(
      elasticsearchAccess(basicCredential).authorization,
      `Basic ${Buffer.from("elastic:secret-password").toString("base64")}`,
    );
  });

  it("validates credential fields by auth type", () => {
    assert.equal(
      elasticsearchCredential.fields.safeParse({
        baseUrl: "https://es.example.com",
        authType: "apiKey",
      }).success,
      false,
    );
    assert.equal(
      elasticsearchCredential.fields.safeParse({
        baseUrl: "https://es.example.com",
        authType: "basic",
        username: "elastic",
      }).success,
      false,
    );
    assert.equal(
      elasticsearchCredential.fields.safeParse({
        baseUrl: "https://es.example.com",
        authType: "basic",
        username: "elastic",
        password: "pass",
      }).success,
      true,
    );
  });

  it("tests the credential with GET /", async () => {
    const calls = mockFetch([{ body: { cluster_name: "test" } }]);
    await elasticsearchCredential.test?.(apiKeyCredential as never);
    assert.equal(urlOf(calls[0]).pathname, "/");
    assert.equal(headersOf(calls[0]).authorization, "ApiKey secret-api-key");
  });
});

describe("elasticsearch requests", () => {
  it("builds index document requests", () => {
    const request = buildRequest(
      elasticsearchConfig.parse({
        resource: "document",
        operation: "indexDocument",
        index: "logs",
        documentId: "1",
        document: '{"message":"hello"}',
        refresh: "wait_for",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/logs/_doc/1",
      query: { refresh: "wait_for" },
      body: { message: "hello" },
    });
  });

  it("builds index document without id", () => {
    const request = buildRequest(
      elasticsearchConfig.parse({
        resource: "document",
        operation: "indexDocument",
        index: "logs",
        document: '{"message":"hello"}',
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/logs/_doc",
      body: { message: "hello" },
    });
  });

  it("builds get, search, update, delete, and create index requests", () => {
    assert.deepEqual(
      buildRequest(
        elasticsearchConfig.parse({
          resource: "document",
          operation: "get",
          index: "logs",
          documentId: "1",
          sourceIncludes: "message",
          sourceExcludes: "secret",
        }),
      ),
      {
        method: "GET",
        path: "/logs/_doc/1",
        query: { _source_includes: "message", _source_excludes: "secret" },
      },
    );

    assert.deepEqual(
      buildRequest(
        elasticsearchConfig.parse({
          resource: "document",
          operation: "search",
          index: "logs",
          query: '{"query":{"match_all":{}}}',
        }),
      ),
      {
        method: "POST",
        path: "/logs/_search",
        body: { query: { match_all: {} } },
      },
    );

    assert.deepEqual(
      buildRequest(
        elasticsearchConfig.parse({
          resource: "document",
          operation: "update",
          index: "logs",
          documentId: "1",
          doc: '{"status":"published"}',
        }),
      ),
      {
        method: "POST",
        path: "/logs/_update/1",
        body: { doc: { status: "published" } },
      },
    );

    assert.deepEqual(
      buildRequest(
        elasticsearchConfig.parse({
          resource: "document",
          operation: "delete",
          index: "logs",
          documentId: "1",
          refresh: "true",
        }),
      ),
      {
        method: "DELETE",
        path: "/logs/_doc/1",
        query: { refresh: "true" },
      },
    );

    assert.deepEqual(
      buildRequest(
        elasticsearchConfig.parse({
          resource: "index",
          operation: "create",
          index: "logs",
          mappings: '{"properties":{"message":{"type":"text"}}}',
          settings: '{"number_of_shards":1}',
        }),
      ),
      {
        method: "PUT",
        path: "/logs",
        body: {
          mappings: { properties: { message: { type: "text" } } },
          settings: { number_of_shards: 1 },
        },
      },
    );
  });

  it("encodes path segments", () => {
    const request = buildRequest(
      elasticsearchConfig.parse({
        resource: "document",
        operation: "get",
        index: "logs-2026/01",
        documentId: "id/with space",
      }),
    );
    assert.equal(request.path, "/logs-2026%2F01/_doc/id%2Fwith%20space");
  });

  it("fails for invalid JSON fields", () => {
    assert.throws(
      () =>
        buildRequest(
          elasticsearchConfig.parse({
            resource: "document",
            operation: "search",
            index: "logs",
            query: "{",
          }),
        ),
      /needs "query" to be valid JSON/,
    );
  });
});

describe("elasticsearch network calls", () => {
  it("sends API key auth and JSON body", async () => {
    const calls = mockFetch([{ body: { _id: "1", result: "created" } }]);
    const result = await run({
      resource: "document",
      operation: "indexDocument",
      index: "logs",
      documentId: "1",
      document: '{"message":"hello"}',
    });

    assert.equal(calls[0]?.url, "https://es.example.com:9200/logs/_doc/1");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "ApiKey secret-api-key");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { message: "hello" });
    assert.deepEqual(result, { port: "out", data: { _id: "1", result: "created" } });
  });

  it("sends basic auth", async () => {
    const calls = mockFetch([{ body: { hits: { hits: [] } } }]);
    await run(
      {
        resource: "document",
        operation: "search",
        index: "logs",
        query: '{"query":{"match_all":{}}}',
      },
      basicCredential,
    );
    assert.equal(
      headersOf(calls[0]).authorization,
      `Basic ${Buffer.from("elastic:secret-password").toString("base64")}`,
    );
  });

  it("returns found:false for missing document get", async () => {
    mockFetch([{ status: 404, body: { _index: "logs", _id: "missing", found: false } }]);
    const result = await run({
      resource: "document",
      operation: "get",
      index: "logs",
      documentId: "missing",
    });
    assert.deepEqual(result, {
      port: "out",
      data: { _index: "logs", _id: "missing", found: false },
    });
  });

  it("fails when deleting a missing document", async () => {
    mockFetch([{ status: 404, body: { _index: "logs", _id: "missing", found: false } }]);
    await assert.rejects(
      run({ resource: "document", operation: "delete", index: "logs", documentId: "missing" }),
      /DELETE \/logs\/_doc\/missing failed \(404\)/,
    );
  });

  it("maps Elasticsearch error shapes and status hints", async () => {
    mockFetch([
      {
        status: 400,
        body: { error: { type: "parsing_exception", reason: "unknown query" }, status: 400 },
      },
    ]);
    await assert.rejects(
      run({ resource: "document", operation: "search", index: "logs", query: '{"query":{}}' }),
      /parsing_exception: unknown query.*Check the index, document, or query/,
    );

    mockFetch([
      { status: 401, body: { error: { type: "security_exception", reason: "missing" } } },
    ]);
    await assert.rejects(
      run({ resource: "document", operation: "search", index: "logs", query: '{"query":{}}' }),
      /did not accept the credentials/,
    );
  });

  it("never leaks secrets in errors", async () => {
    mockFetch([
      { status: 403, body: { error: { type: "security_exception", reason: "forbidden" } } },
    ]);
    await assert.rejects(
      callElasticsearch(
        elasticsearchAccess(apiKeyCredential),
        { method: "GET", path: "/" },
        options,
      ),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /secret-api-key/);
        assert.match(message, /Elasticsearch denied this action/);
        return true;
      },
    );

    mockFetch([{ status: 401, body: { error: "unauthorized" } }]);
    await assert.rejects(
      callElasticsearch(
        elasticsearchAccess(basicCredential),
        { method: "GET", path: "/" },
        options,
      ),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /secret-password/);
        assert.doesNotMatch(message, /elastic:secret-password/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "document", operation: "get", index: "logs", documentId: "1" }, null),
      /needs an Elasticsearch credential/,
    );
  });
});

describe("elasticsearch error helper", () => {
  it("formats ES error objects", () => {
    const error = elasticsearchErrorOf("GET /logs/_doc/1", 404, {
      error: { type: "index_not_found_exception", reason: "no such index [logs]" },
      status: 404,
    });
    assert.match(error.message, /index_not_found_exception: no such index \[logs\]/);
    assert.equal(error.status, 404);
  });
});
