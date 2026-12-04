// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  callGraphql,
  GRAPHQL_CREDENTIAL,
  graphqlAccess,
  parseHeaders,
  parseVariables,
} from "./api";
import { graphqlConfig } from "./config";
import { graphqlCredential } from "./credential";
import { credentialTypes, nodes } from "./index";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { endpoint: "https://api.example.com/graphql", headers: {} };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: GRAPHQL_CREDENTIAL,
  data: {
    endpoint: "https://api.example.com/graphql",
    bearerToken: "secret-token",
    headers: '{"X-Custom":"1"}',
  },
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
    const body = answer.text ?? JSON.stringify(answer.body ?? {});
    return new Response(body, { status: answer.status ?? 200 });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("graphql.api");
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

describe("graphql package", () => {
  it("exports the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["graphql.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["graphql.endpoint"],
    );
  });
});

describe("graphql config", () => {
  it("parses execute config", () => {
    const config = graphqlConfig.parse({
      operation: "execute",
      query: "{ viewer { id } }",
      variables: '{"id":"1"}',
      operationName: "Viewer",
    });
    assert.equal(config.operation, "execute");
    assert.equal(config.query, "{ viewer { id } }");
    assert.equal(config.operationName, "Viewer");
  });

  it("requires a query", () => {
    assert.equal(graphqlConfig.safeParse({ operation: "execute", query: "" }).success, false);
  });
});

describe("graphql credential and access", () => {
  it("needs the right credential type and endpoint", () => {
    assert.throws(() => graphqlAccess(null), /needs a GraphQL endpoint credential/);
    assert.throws(
      () => graphqlAccess({ type: GRAPHQL_CREDENTIAL, data: { endpoint: "" } }),
      /no "endpoint"/,
    );
    assert.throws(
      () => graphqlAccess({ type: GRAPHQL_CREDENTIAL, data: { endpoint: "ftp://example.com" } }),
      /must use http or https/,
    );
  });

  it("parses custom headers and applies bearer token", () => {
    const result = graphqlAccess(credential);
    assert.equal(result.endpoint, "https://api.example.com/graphql");
    assert.equal(result.headers.authorization, "Bearer secret-token");
    assert.equal(result.headers["X-Custom"], "1");
  });

  it("lets the bearer token replace a custom Authorization header of any case", () => {
    const result = graphqlAccess({
      type: GRAPHQL_CREDENTIAL,
      data: {
        endpoint: "https://api.example.com/graphql",
        bearerToken: "secret-token",
        headers: '{"Authorization":"Token custom"}',
      },
    });
    assert.deepEqual(result.headers, { authorization: "Bearer secret-token" });
  });

  it("sends one value per header name, whatever the case", async () => {
    const calls = mockFetch([{ body: { data: {} } }]);
    await callGraphql(
      {
        endpoint: "https://api.example.com/graphql",
        headers: { Authorization: "Token custom", "Content-Type": "application/graphql" },
      },
      { query: "{ a }" },
      { signal, timeoutMs: 5_000 },
    );
    const sent = headersOf(calls[0]);
    const names = Object.keys(sent).map((name) => name.toLowerCase());
    assert.equal(new Set(names).size, names.length);
    assert.equal(sent.Authorization, "Token custom");
    assert.equal(sent["Content-Type"], "application/graphql");
  });

  it("rejects invalid headers JSON", () => {
    assert.throws(() => parseHeaders("{"), /must be valid JSON/);
    assert.throws(() => parseHeaders("[]"), /must be a JSON object/);
    assert.throws(() => parseHeaders('{"X":1}'), /must be a string/);
  });

  it("tests the credential with a typename query", async () => {
    const calls = mockFetch([{ body: { data: { __typename: "Query" } } }]);
    await graphqlCredential.test?.(credential as never);
    assert.equal(calls[0]?.url, "https://api.example.com/graphql");
    assert.equal(calls[0]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[0]), { query: "{ __typename }" });
    assert.equal(headersOf(calls[0]).authorization, "Bearer secret-token");
  });
});

describe("graphql variables", () => {
  it("parses JSON object variables", () => {
    assert.deepEqual(parseVariables('{"id":1}'), { id: 1 });
    assert.equal(parseVariables(undefined), undefined);
    assert.equal(parseVariables("  "), undefined);
  });

  it("rejects invalid variables", () => {
    assert.throws(() => parseVariables("{"), /must be valid JSON/);
    assert.throws(() => parseVariables("[]"), /must be a JSON object/);
  });
});

describe("graphql execution", () => {
  it("sends query, variables, and operationName", async () => {
    const calls = mockFetch([{ body: { data: { ok: true } } }]);
    const result = await callGraphql(
      access,
      {
        query: "query Ping($id: ID!) { node(id: $id) { id } }",
        variables: { id: "1" },
        operationName: "Ping",
      },
      options,
    );

    assert.deepEqual(result, { data: { ok: true } });
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(bodyOf(calls[0]), {
      query: "query Ping($id: ID!) { node(id: $id) { id } }",
      variables: { id: "1" },
      operationName: "Ping",
    });
  });

  it("surfaces GraphQL errors", async () => {
    mockFetch([{ body: { errors: [{ message: "Bad field" }] } }]);
    await assert.rejects(
      callGraphql(access, { query: "{ bad }" }, options),
      /returned errors.*Bad field/,
    );
  });

  it("surfaces HTTP errors with hints", async () => {
    mockFetch([{ status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(
      callGraphql(access, { query: "{ __typename }" }, options),
      /GraphQL request failed \(401\).*Unauthorized.*rejected the credentials/,
    );
  });

  it("does not leak secrets in errors", async () => {
    const secretAccess = {
      endpoint: "https://api.example.com/graphql",
      headers: { authorization: "Bearer secret-token" },
    };
    mockFetch([{ status: 403, body: { message: "Forbidden" } }]);
    await assert.rejects(
      callGraphql(secretAccess, { query: "{ __typename }" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /secret-token/);
        return true;
      },
    );
  });
});

describe("graphql node", () => {
  it("runs execute and returns data", async () => {
    const calls = mockFetch([{ body: { data: { viewer: { id: "1" } } } }]);
    const result = await run({
      operation: "execute",
      query: "query Viewer { viewer { id } }",
      variables: '{"flag":true}',
      operationName: "Viewer",
    });

    assert.deepEqual(result, { port: "out", data: { data: { viewer: { id: "1" } } } });
    assert.deepEqual(bodyOf(calls[0]), {
      query: "query Viewer { viewer { id } }",
      variables: { flag: true },
      operationName: "Viewer",
    });
    assert.equal(headersOf(calls[0]).authorization, "Bearer secret-token");
    assert.equal(headersOf(calls[0])["X-Custom"], "1");
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ operation: "execute", query: "{ __typename }" }, null),
      /needs a GraphQL endpoint credential/,
    );
  });

  it("fails on invalid variables JSON", async () => {
    await assert.rejects(
      run({ operation: "execute", query: "{ __typename }", variables: "[]" }),
      /Variables must be a JSON object/,
    );
  });
});
