// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  CONVEX_CREDENTIAL,
  ConvexError,
  callConvex,
  convexAccess,
  convexErrorOf,
  normalizeDeploymentUrl,
  parseArgs,
} from "./api";
import { convexConfig } from "./config";
import { convexCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = {
  deploymentUrl: "https://happy-animal-123.convex.cloud",
  authType: "bearer" as const,
  token: "convex-secret-token",
};
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: CONVEX_CREDENTIAL,
  data: {
    deploymentUrl: "https://happy-animal-123.convex.cloud",
    authType: "bearer",
    token: "convex-secret-token",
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
  const definition = def("convex.api");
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

describe("convex config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      convexConfig.safeParse({ resource: "function", operation: "unknown" }).success,
      false,
    );
    assert.equal(
      convexConfig.safeParse({
        resource: "function",
        operation: "runQuery",
        path: "messages:list",
      }).success,
      true,
    );
  });

  it("accepts an empty path in schema but buildRequest rejects it", () => {
    const result = convexConfig.safeParse({
      resource: "function",
      operation: "runQuery",
      path: " ",
    });
    assert.equal(result.success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["convex.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["convex.connection"],
    );
  });
});

describe("convex credential", () => {
  it("needs the right type and deployment URL", () => {
    assert.throws(() => convexAccess(null), /needs a Convex connection credential/);
    assert.throws(
      () => convexAccess({ type: CONVEX_CREDENTIAL, data: { deploymentUrl: " " } }),
      /no "deploymentUrl"/,
    );
  });

  it("validates deployment URL format", () => {
    assert.throws(
      () => normalizeDeploymentUrl("ftp://example.convex.cloud"),
      /must use http or https/,
    );
    assert.equal(
      normalizeDeploymentUrl("https://happy-animal-123.convex.cloud/"),
      "https://happy-animal-123.convex.cloud",
    );
  });

  it("requires a token for bearer auth", () => {
    assert.throws(
      () =>
        convexAccess({
          type: CONVEX_CREDENTIAL,
          data: { deploymentUrl: "https://happy-animal-123.convex.cloud", authType: "bearer" },
        }),
      /has no "token"/,
    );
  });

  it("tests connectivity by accepting a 200 error response", async () => {
    const calls = mockFetch([
      {
        status: 200,
        body: { status: "error", errorMessage: "Function not found" },
      },
    ]);
    await convexCredential.test?.(credential as never);
    assert.equal(calls[0]?.url, "https://happy-animal-123.convex.cloud/api/query");
    assert.deepEqual(bodyOf(calls[0]), {
      path: "__zerodot_connectivity_test__:ping",
      args: {},
      format: "json",
    });
    assert.equal(headersOf(calls[0]).authorization, "Bearer convex-secret-token");
  });

  it("fails the test on auth errors", async () => {
    mockFetch([{ status: 401, body: { status: "error", errorMessage: "Unauthorized" } }]);
    await assert.rejects(
      Promise.resolve(convexCredential.test?.(credential as never)),
      /Unauthorized.*did not accept the token/,
    );
  });
});

describe("convex args and requests", () => {
  it("parses args from object or JSON string", () => {
    assert.deepEqual(parseArgs({ a: 1 }), { a: 1 });
    assert.deepEqual(parseArgs('{"a":1}'), { a: 1 });
    assert.deepEqual(parseArgs(""), {});
    assert.deepEqual(parseArgs(undefined), {});
    assert.throws(() => parseArgs("[1,2]"), /must be a JSON object/);
    assert.throws(() => parseArgs("{"), /must be valid JSON/);
  });

  it("builds requests for query, mutation, and action", () => {
    assert.deepEqual(
      buildRequest(
        convexConfig.parse({
          resource: "function",
          operation: "runQuery",
          path: "messages:list",
          args: { channel: "general" },
        }),
      ),
      { kind: "query", path: "messages:list", args: { channel: "general" } },
    );
    assert.deepEqual(
      buildRequest(
        convexConfig.parse({
          resource: "function",
          operation: "runMutation",
          path: "messages:send",
          args: '{"body":"hi"}',
        }),
      ),
      { kind: "mutation", path: "messages:send", args: { body: "hi" } },
    );
    assert.deepEqual(
      buildRequest(
        convexConfig.parse({
          resource: "function",
          operation: "runAction",
          path: "ai:generate",
        }),
      ),
      { kind: "action", path: "ai:generate", args: {} },
    );
  });

  it("fails for missing path", () => {
    assert.throws(
      () =>
        buildRequest(
          convexConfig.parse({ resource: "function", operation: "runQuery", path: " " }),
        ),
      /needs "path"/,
    );
  });
});

describe("convex network calls", () => {
  it("runs a query and returns the value on success", async () => {
    const calls = mockFetch([
      { body: { status: "success", value: [{ _id: "1", text: "hi" }], logLines: [] } },
    ]);
    const result = await run({
      resource: "function",
      operation: "runQuery",
      path: "messages:list",
      args: { channel: "general" },
    });

    assert.equal(calls[0]?.url, "https://happy-animal-123.convex.cloud/api/query");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer convex-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), {
      path: "messages:list",
      args: { channel: "general" },
      format: "json",
    });
    assert.deepEqual(result, { port: "out", data: [{ _id: "1", text: "hi" }] });
  });

  it("runs mutations and actions on the right endpoint", async () => {
    const calls = mockFetch([
      { body: { status: "success", value: { id: "m1" } } },
      { body: { status: "success", value: "ok" } },
    ]);

    await run({ resource: "function", operation: "runMutation", path: "messages:send", args: {} });
    await run({ resource: "function", operation: "runAction", path: "ai:generate", args: {} });

    assert.equal(calls[0]?.url, "https://happy-animal-123.convex.cloud/api/mutation");
    assert.equal(calls[1]?.url, "https://happy-animal-123.convex.cloud/api/action");
  });

  it("drops a trailing /api, a query, and a hash from the deployment URL", () => {
    assert.equal(
      normalizeDeploymentUrl("https://happy-animal-123.convex.cloud/api/"),
      "https://happy-animal-123.convex.cloud",
    );
    assert.equal(
      normalizeDeploymentUrl("https://convex.example.com/prefix?a=1#b"),
      "https://convex.example.com/prefix",
    );
  });

  it("keeps a sub-path in the deployment URL", async () => {
    const calls = mockFetch([{ body: { status: "success", value: [] } }]);
    await callConvex(
      { deploymentUrl: "https://convex.example.com/prefix", authType: "none" },
      "query",
      "messages:list",
      {},
      options,
    );
    assert.equal(calls[0]?.url, "https://convex.example.com/prefix/api/query");
  });

  it("omits authorization when auth is none", async () => {
    const calls = mockFetch([{ body: { status: "success", value: [] } }]);
    await run(
      { resource: "function", operation: "runQuery", path: "messages:list", args: {} },
      {
        type: CONVEX_CREDENTIAL,
        data: { deploymentUrl: "https://happy-animal-123.convex.cloud", authType: "none" },
      },
    );
    assert.equal(headersOf(calls[0]).authorization, undefined);
  });

  it("throws on Convex error status and includes error data", async () => {
    mockFetch([
      {
        body: {
          status: "error",
          errorMessage: "Invalid argument",
          errorData: { code: "bad_input" },
        },
      },
    ]);
    await assert.rejects(
      run({ resource: "function", operation: "runQuery", path: "messages:list", args: {} }),
      (error: unknown) => {
        assert.ok(error instanceof ConvexError);
        assert.match(error.message, /Invalid argument/);
        assert.deepEqual(error.errorData, { code: "bad_input" });
        return true;
      },
    );
  });

  it("maps HTTP errors with hints", async () => {
    mockFetch([{ status: 401, body: { errorMessage: "bad token" } }]);
    await assert.rejects(
      run({ resource: "function", operation: "runQuery", path: "messages:list", args: {} }),
      /bad token.*did not accept the token/,
    );
  });

  it("never leaks the token in errors", async () => {
    mockFetch([{ status: 500, body: { errorMessage: "server error" } }]);
    await assert.rejects(
      callConvex(access, "query", "messages:list", {}, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /convex-secret-token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "function", operation: "runQuery", path: "messages:list" }, null),
      /needs a Convex connection credential/,
    );
  });
});

describe("convex error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = convexErrorOf("query messages:list", 403, { errorMessage: "FORBIDDEN" });
    assert.match(error.message, /FORBIDDEN/);
    assert.doesNotMatch(error.message, /convex-secret-token/);
    assert.equal(error.status, 403);
  });
});
