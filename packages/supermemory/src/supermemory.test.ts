// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { canBeTool, suppliesOf, TOOL_KIND } from "@zerodot/node-sdk";
import {
  callSupermemory,
  extractProfileFacts,
  extractResults,
  SUPERMEMORY_API,
  SUPERMEMORY_CREDENTIAL,
  SupermemoryError,
  supermemoryAccess,
  supermemoryErrorOf,
} from "./api";
import { credentialTypes, nodes } from "./index";
import { bucketsOf, buildRequest, idsOf, namespaceOf } from "./request";

const signal = new AbortController().signal;
const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

const supermemoryNode = nodes.find((entry) => entry.type === "supermemory.api");
const supermemoryCred = credentialTypes.find((entry) => entry.type === SUPERMEMORY_CREDENTIAL);

const credential = {
  type: SUPERMEMORY_CREDENTIAL,
  data: {
    apiKey: "sm_secret_key",
    defaultNamespace: "user_default",
  },
};

const baseConfig = () => ({
  operation: "add" as const,
  toolDescription: "",
  namespace: "user_123",
  content: "I build workflows in TypeScript",
  customId: "",
  taskType: "memory" as const,
  query: "",
  searchMode: "hybrid" as const,
  listType: "memories" as const,
  buckets: "",
  ids: "",
  dryRun: false,
  limit: 10,
  metadata: "",
  filter: "",
  timeoutMs: 30_000,
});

describe("supermemory credential & access", () => {
  it("validates credential and normalizes baseUrl", () => {
    const access = supermemoryAccess(credential);
    assert.equal(access.apiKey, "sm_secret_key");
    assert.equal(access.baseUrl, SUPERMEMORY_API);
    assert.equal(access.defaultNamespace, "user_default");

    const custom = supermemoryAccess({
      type: SUPERMEMORY_CREDENTIAL,
      data: { apiKey: "sm_k", baseUrl: "https://proxy.example.com/" },
    });
    assert.equal(custom.baseUrl, "https://proxy.example.com");
  });

  it("rejects missing or invalid credential fields", () => {
    assert.throws(() => supermemoryAccess(null), /Supermemory credential/);
    assert.throws(
      () => supermemoryAccess({ type: SUPERMEMORY_CREDENTIAL, data: {} }),
      /has no "apiKey"/,
    );
    assert.throws(
      () =>
        supermemoryAccess({
          type: SUPERMEMORY_CREDENTIAL,
          data: { apiKey: "sm_k", baseUrl: "ftp://bad.host" },
        }),
      /http or https/,
    );
  });

  it("tests credentials with Bearer auth against /ns/{ns}/list/documents", async () => {
    const seen: { url: string; auth: string | null }[] = [];
    globalThis.fetch = (async (input, init) => {
      seen.push({
        url: String(input),
        auth: new Headers(init?.headers).get("authorization"),
      });
      return new Response(JSON.stringify({ documents: [] }), { status: 200 });
    }) as typeof fetch;

    await supermemoryCred?.test?.(credential);
    assert.equal(seen.length, 1);
    assert.equal(seen[0]?.url, "https://api.supermemory.ai/ns/user_default/list/documents?limit=1");
    assert.equal(seen[0]?.auth, "Bearer sm_secret_key");
  });
});

describe("supermemory request builders", () => {
  it("resolves namespace with fallback and validates path safety", () => {
    assert.equal(namespaceOf("", "org/user 1"), "org%2Fuser%201");
    assert.throws(() => namespaceOf("", ""), /needs "namespace"/);
    assert.throws(() => namespaceOf("..", ""), /not valid/);
  });

  it("parses ids and buckets from text or JSON", () => {
    assert.deepEqual(idsOf("m1, m2"), ["m1", "m2"]);
    assert.deepEqual(idsOf('["m1", "m2"]'), ["m1", "m2"]);
    assert.throws(() => idsOf(""), /needs "ids"/);
    assert.deepEqual(bucketsOf("preferences, goals"), ["preferences", "goals"]);
    assert.equal(bucketsOf("   "), undefined);
  });

  it("builds requests for add, search, profile, list, and delete operations", () => {
    const addReq = buildRequest({
      ...baseConfig(),
      customId: "doc-1",
      metadata: '{"source":"chat"}',
    });
    assert.equal(addReq.method, "POST");
    assert.equal(addReq.path, "/ns/user_123/document");
    assert.deepEqual(addReq.body, {
      content: "I build workflows in TypeScript",
      taskType: "memory",
      customId: "doc-1",
      metadata: { source: "chat" },
    });

    const searchReq = buildRequest({
      ...baseConfig(),
      operation: "search",
      query: "TypeScript",
      searchMode: "memories",
      limit: 5,
    });
    assert.equal(searchReq.path, "/ns/user_123/search");
    assert.deepEqual(searchReq.body, {
      query: "TypeScript",
      searchMode: "memories",
      limit: 5,
    });

    const profileReq = buildRequest({
      ...baseConfig(),
      operation: "profile",
      buckets: "preferences, goals",
    });
    assert.equal(profileReq.path, "/ns/user_123/profile");
    assert.deepEqual(profileReq.body, { buckets: ["preferences", "goals"] });

    const listReq = buildRequest({
      ...baseConfig(),
      operation: "list",
      listType: "documents",
      limit: 25,
    });
    assert.equal(listReq.path, "/ns/user_123/list/documents");
    assert.deepEqual(listReq.query, { limit: 25 });

    const delReq = buildRequest({
      ...baseConfig(),
      operation: "deleteMemories",
      ids: "mem_1, mem_2",
    });
    assert.equal(delReq.method, "DELETE");
    assert.equal(delReq.path, "/ns/user_123/memories");
    assert.deepEqual(delReq.body, { ids: ["mem_1", "mem_2"] });

    const delSemReq = buildRequest({
      ...baseConfig(),
      operation: "deleteSemantic",
      query: "old project",
      dryRun: true,
    });
    assert.equal(delSemReq.method, "DELETE");
    assert.equal(delSemReq.path, "/ns/user_123/memories/semantic");
    assert.deepEqual(delSemReq.body, { query: "old project", dryRun: true });
  });
});

describe("supermemory error handling & response normalization", () => {
  it("formats helpful SupermemoryError without secrets", () => {
    const err = supermemoryErrorOf(
      "POST /ns/user_123/search",
      401,
      { error: { message: "Invalid bearer token" } },
      15,
    );
    assert.ok(err instanceof SupermemoryError);
    assert.equal(err.status, 401);
    assert.equal(err.retryAfter, 15);
    assert.match(err.message, /Invalid bearer token/);
    assert.match(err.message, /did not accept the API key/);
    assert.match(err.message, /15 seconds/);
  });

  it("extracts search results and profile facts cleanly", () => {
    const results = extractResults({
      results: [{ id: "m1", memory: "Uses TypeScript", similarity: 0.92, isLatest: true }],
    });
    assert.equal(results.length, 1);
    assert.equal(results[0]?.content, "Uses TypeScript");
    assert.equal(results[0]?.similarity, 0.92);

    const profile = extractProfileFacts({
      profile: {
        static: ["Prefers TypeScript", "Uses Vim"],
        dynamic: ["Building nodes", "Uses Vim"],
        buckets: { goals: ["Ship v1"] },
      },
    });
    assert.deepEqual(profile.allFacts, [
      "Prefers TypeScript",
      "Uses Vim",
      "Building nodes",
      "Ship v1",
    ]);
  });

  it("forwards HTTP error details from callSupermemory", async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ message: "Quota exceeded" }), {
        status: 429,
        headers: { "retry-after": "30" },
      })) as typeof fetch;

    const access = supermemoryAccess(credential);
    await assert.rejects(
      () =>
        callSupermemory(
          access,
          { method: "POST", path: "/ns/u1/search", body: { query: "hi" } },
          { signal, timeoutMs: 5000 },
        ),
      /Quota exceeded.*30 seconds/,
    );
  });
});

describe("supermemory.api node & supply modes", () => {
  it("declares supplyModes for searchAsTool, saveAsTool, and profileAsTool", () => {
    assert.ok(supermemoryNode);
    assert.equal(suppliesOf(supermemoryNode, { operation: "add" }), undefined);
    assert.equal(suppliesOf(supermemoryNode, { operation: "searchAsTool" }), TOOL_KIND);
    assert.equal(suppliesOf(supermemoryNode, { operation: "saveAsTool" }), TOOL_KIND);
    assert.equal(suppliesOf(supermemoryNode, { operation: "profileAsTool" }), TOOL_KIND);
    assert.equal(canBeTool(supermemoryNode, { operation: "add" }), true);
    assert.equal(canBeTool(supermemoryNode, { operation: "searchAsTool" }), false);
  });

  it("runs search step and normalizes results", async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          results: [{ id: "m1", memory: "Prefers dark mode", similarity: 0.95 }],
        }),
        { status: 200 },
      )) as typeof fetch;

    const out = await supermemoryNode?.run({
      config: { ...baseConfig(), operation: "search", query: "theme" },
      input: {},
      credential,
      signal,
      scope: {},
      sandbox: null,
      tables: null,
    });
    assert.deepEqual(out, {
      port: "out",
      data: [
        {
          id: "m1",
          content: "Prefers dark mode",
          similarity: 0.95,
          metadata: undefined,
          isLatest: undefined,
          isInference: undefined,
        },
      ],
    });
  });

  it("builds searchAsTool, saveAsTool, and profileAsTool NodeTools", async () => {
    const calls: { url: string; body: unknown }[] = [];
    globalThis.fetch = (async (input, init) => {
      calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
      return new Response(
        JSON.stringify({
          results: [{ id: "m1", memory: "Uses Postgres", similarity: 0.9 }],
          profile: { static: ["Uses Postgres"], dynamic: [] },
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const searchTool = supermemoryNode?.supply?.({
      config: { ...baseConfig(), operation: "searchAsTool", limit: 4 },
      credential,
      signal,
      scope: {},
      sandbox: null,
      tables: null,
      node: { id: "n1", name: "Supermemory Search" },
    }) as { spec: { name: string }; call(input: unknown, signal?: AbortSignal): Promise<unknown> };

    assert.equal(searchTool.spec.name, "Supermemory_Search");
    await searchTool.call({ query: "database" }, signal);
    assert.equal(calls[0]?.url, "https://api.supermemory.ai/ns/user_123/search");

    const saveTool = supermemoryNode?.supply?.({
      config: { ...baseConfig(), operation: "saveAsTool" },
      credential,
      signal,
      scope: {},
      sandbox: null,
      tables: null,
      node: { id: "n2", name: "Save Supermemory" },
    }) as { spec: { name: string }; call(input: unknown, signal?: AbortSignal): Promise<unknown> };

    await saveTool.call({ content: "Prefers coffee" }, signal);
    assert.equal(calls[1]?.url, "https://api.supermemory.ai/ns/user_123/document");
    const saveBody = calls[1]?.body as { content?: unknown } | undefined;
    assert.equal(saveBody?.content, "Prefers coffee");

    const profileTool = supermemoryNode?.supply?.({
      config: { ...baseConfig(), operation: "profileAsTool" },
      credential,
      signal,
      scope: {},
      sandbox: null,
      tables: null,
      node: { id: "n3", name: "User Profile" },
    }) as { spec: { name: string }; call(input: unknown, signal?: AbortSignal): Promise<unknown> };

    await profileTool.call({ buckets: "preferences" }, signal);
    assert.equal(calls[2]?.url, "https://api.supermemory.ai/ns/user_123/profile");
    const profileBody = calls[2]?.body as { buckets?: unknown } | undefined;
    assert.deepEqual(profileBody?.buckets, ["preferences"]);
  });
});
