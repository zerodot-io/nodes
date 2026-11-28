// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { canBeTool, suppliesOf, TOOL_KIND } from "@zerodot/node-sdk";
import {
  callMem0,
  extractMemories,
  MEM0_API,
  MEM0_CREDENTIAL,
  Mem0Error,
  mem0Access,
  mem0ErrorOf,
} from "./api";
import { credentialTypes, nodes } from "./index";
import { buildRequest, memoryIdOf, mergeFilters, messagesOf, scopeOf } from "./request";

const signal = new AbortController().signal;
const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

const mem0Node = nodes.find((entry) => entry.type === "mem0.api");
const mem0Cred = credentialTypes.find((entry) => entry.type === MEM0_CREDENTIAL);

const cloudCredential = {
  type: MEM0_CREDENTIAL,
  data: {
    deployment: "cloud",
    apiKey: "m0-secret-key",
    orgId: "org_1",
    projectId: "proj_1",
  },
};

const ossCredential = {
  type: MEM0_CREDENTIAL,
  data: {
    deployment: "selfHosted",
    baseUrl: "http://localhost:8000/",
    apiKey: "oss-key",
  },
};

const baseConfig = () => ({
  operation: "add" as const,
  toolDescription: "",
  userId: "alice",
  agentId: "",
  runId: "",
  appId: "",
  inputMode: "text" as const,
  text: "I prefer dark mode",
  messages: "",
  query: "",
  memoryId: "",
  limit: 10,
  page: 1,
  metadata: "",
  filters: "",
  infer: true,
  customInstructions: "",
  timeoutMs: 30_000,
});

describe("mem0 credential & access", () => {
  it("validates cloud and self-hosted credentials", () => {
    const cloud = mem0Access(cloudCredential);
    assert.equal(cloud.deployment, "cloud");
    assert.equal(cloud.baseUrl, MEM0_API);
    assert.equal(cloud.apiKey, "m0-secret-key");
    assert.equal(cloud.orgId, "org_1");
    assert.equal(cloud.projectId, "proj_1");

    const oss = mem0Access(ossCredential);
    assert.equal(oss.deployment, "selfHosted");
    assert.equal(oss.baseUrl, "http://localhost:8000");
    assert.equal(oss.apiKey, "oss-key");

    const ossNoAuth = mem0Access({
      type: MEM0_CREDENTIAL,
      data: { deployment: "selfHosted", baseUrl: "https://mem0.internal" },
    });
    assert.equal(ossNoAuth.apiKey, undefined);
  });

  it("rejects missing API key on cloud and missing baseUrl on self-hosted", () => {
    assert.throws(() => mem0Access(null), /needs a Mem0 credential/);
    assert.throws(
      () => mem0Access({ type: MEM0_CREDENTIAL, data: { deployment: "cloud" } }),
      /has no "apiKey"/,
    );
    assert.throws(
      () => mem0Access({ type: MEM0_CREDENTIAL, data: { deployment: "selfHosted" } }),
      /needs "baseUrl"/,
    );
    assert.throws(
      () =>
        mem0Access({
          type: MEM0_CREDENTIAL,
          data: { deployment: "selfHosted", baseUrl: "ftp://bad.host" },
        }),
      /http or https/,
    );
  });

  it("tests cloud credentials with GET /v1/ping/ and Token auth", async () => {
    const seen: { url: string; auth: string | null }[] = [];
    globalThis.fetch = (async (input, init) => {
      seen.push({
        url: String(input),
        auth: new Headers(init?.headers).get("authorization"),
      });
      return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
    }) as typeof fetch;

    await mem0Cred?.test?.(cloudCredential);
    assert.equal(seen.length, 1);
    assert.equal(seen[0]?.url, "https://api.mem0.ai/v1/ping/?org_id=org_1&project_id=proj_1");
    assert.equal(seen[0]?.auth, "Token m0-secret-key");
  });

  it("tests self-hosted credentials with GET /memories and x-api-key", async () => {
    const seen: { url: string; apiKey: string | null }[] = [];
    globalThis.fetch = (async (input, init) => {
      seen.push({
        url: String(input),
        apiKey: new Headers(init?.headers).get("x-api-key"),
      });
      return new Response("[]", { status: 200 });
    }) as typeof fetch;

    await mem0Cred?.test?.(ossCredential);
    assert.equal(seen.length, 1);
    assert.equal(seen[0]?.url, "http://localhost:8000/memories?user_id=__zerodot_ping__");
    assert.equal(seen[0]?.apiKey, "oss-key");
  });
});

describe("mem0 request builders", () => {
  it("requires at least one scope identifier", () => {
    assert.throws(() => scopeOf({ userId: "", agentId: "", runId: "", appId: "" }), /at least one/);
    assert.deepEqual(scopeOf({ userId: "alice", runId: "r1" }), { user_id: "alice", run_id: "r1" });
  });

  it("validates memoryId against traversal", () => {
    assert.throws(() => memoryIdOf("", "get"), /needs "memoryId"/);
    assert.throws(() => memoryIdOf("../etc/passwd", "get"), /not a valid ID/);
    assert.equal(memoryIdOf("mem_123-abc", "get"), "mem_123-abc");
  });

  it("parses text and JSON messages", () => {
    assert.deepEqual(messagesOf({ inputMode: "text", text: "Hello", messages: "" }), [
      { role: "user", content: "Hello" },
    ]);
    assert.deepEqual(
      messagesOf({
        inputMode: "messages",
        text: "",
        messages: '[{"role":"user","content":"Hi"},{"role":"assistant","content":"Hello"}]',
      }),
      [
        { role: "user", content: "Hi" },
        { role: "assistant", content: "Hello" },
      ],
    );
    assert.throws(
      () =>
        messagesOf({
          inputMode: "messages",
          text: "",
          messages: '[{"role":"system","content":"x"}]',
        }),
      /user or assistant/,
    );
  });

  it("merges scope and logical filters cleanly", () => {
    assert.deepEqual(mergeFilters({ user_id: "alice" }, { category: "food" }), {
      user_id: "alice",
      category: "food",
    });
    assert.deepEqual(
      mergeFilters({ user_id: "alice" }, { AND: [{ categories: { in: ["food"] } }] }),
      { AND: [{ user_id: "alice" }, { categories: { in: ["food"] } }] },
    );
  });

  it("builds cloud v3/v1 and self-hosted requests", () => {
    const addCloud = buildRequest("cloud", baseConfig());
    assert.equal(addCloud.method, "POST");
    assert.equal(addCloud.path, "/v3/memories/add/");
    assert.deepEqual(addCloud.body, {
      messages: [{ role: "user", content: "I prefer dark mode" }],
      user_id: "alice",
      infer: true,
    });

    const searchCloud = buildRequest("cloud", {
      ...baseConfig(),
      operation: "search",
      query: "theme",
      limit: 5,
    });
    assert.equal(searchCloud.path, "/v3/memories/search/");
    assert.deepEqual(searchCloud.body, {
      query: "theme",
      filters: { user_id: "alice" },
      top_k: 5,
    });

    const getAllOss = buildRequest("selfHosted", {
      ...baseConfig(),
      operation: "getAll",
      limit: 20,
      page: 2,
    });
    assert.equal(getAllOss.method, "GET");
    assert.equal(getAllOss.path, "/memories");
    assert.deepEqual(getAllOss.query, { user_id: "alice", page: 2, page_size: 20 });

    const updateCloud = buildRequest("cloud", {
      ...baseConfig(),
      operation: "update",
      memoryId: "m1",
      text: "Updated fact",
      metadata: '{"pin":true}',
    });
    assert.equal(updateCloud.method, "PUT");
    assert.equal(updateCloud.path, "/v1/memories/m1/");
    assert.deepEqual(updateCloud.body, { text: "Updated fact", metadata: { pin: true } });
  });
});

describe("mem0 error handling & normalization", () => {
  it("formats helpful Mem0Error without secrets", () => {
    const err = mem0ErrorOf("POST /v3/memories/search/", 401, { detail: "Invalid token" }, 12);
    assert.ok(err instanceof Mem0Error);
    assert.equal(err.status, 401);
    assert.equal(err.retryAfter, 12);
    assert.match(err.message, /Invalid token/);
    assert.match(err.message, /did not accept the API key/);
    assert.match(err.message, /12 seconds/);
  });

  it("normalizes both cloud results and OSS arrays", () => {
    const fromCloud = extractMemories({
      results: [{ id: "1", memory: "Likes tea", score: 0.9, categories: ["food"] }],
    });
    assert.equal(fromCloud.length, 1);
    assert.equal(fromCloud[0]?.memory, "Likes tea");
    assert.equal(fromCloud[0]?.score, 0.9);

    const fromOss = extractMemories([{ id: "2", text: "Lives in NYC" }]);
    assert.equal(fromOss.length, 1);
    assert.equal(fromOss[0]?.memory, "Lives in NYC");
  });

  it("sends org_id and project_id in body for POST on cloud", async () => {
    let seenBody: unknown;
    globalThis.fetch = (async (_input, init) => {
      seenBody = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ event_id: "ev-1" }), { status: 202 });
    }) as typeof fetch;

    const access = mem0Access(cloudCredential);
    const result = await callMem0(
      access,
      { method: "POST", path: "/v3/memories/add/", body: { messages: [], user_id: "alice" } },
      { signal, timeoutMs: 5000 },
    );
    assert.deepEqual(result, { event_id: "ev-1" });
    assert.deepEqual(seenBody, {
      messages: [],
      user_id: "alice",
      org_id: "org_1",
      project_id: "proj_1",
    });
  });
});

describe("mem0.api node & supply modes", () => {
  it("declares supplyModes for searchAsTool and saveAsTool", () => {
    assert.ok(mem0Node);
    assert.equal(suppliesOf(mem0Node, { operation: "add" }), undefined);
    assert.equal(suppliesOf(mem0Node, { operation: "searchAsTool" }), TOOL_KIND);
    assert.equal(suppliesOf(mem0Node, { operation: "saveAsTool" }), TOOL_KIND);
    assert.equal(canBeTool(mem0Node, { operation: "add" }), true);
    assert.equal(canBeTool(mem0Node, { operation: "searchAsTool" }), false);
  });

  it("runs search step and normalizes items", async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          results: [{ id: "m1", memory: "Drinks oat latte", score: 0.88 }],
        }),
        { status: 200 },
      )) as typeof fetch;

    const out = await mem0Node?.run({
      config: { ...baseConfig(), operation: "search", query: "coffee" },
      input: {},
      credential: cloudCredential,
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
          memory: "Drinks oat latte",
          score: 0.88,
          metadata: undefined,
          categories: undefined,
          createdAt: undefined,
          updatedAt: undefined,
        },
      ],
    });
  });

  it("builds searchAsTool and saveAsTool NodeTools", async () => {
    const calls: { url: string; body: unknown }[] = [];
    globalThis.fetch = (async (input, init) => {
      calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
      return new Response(
        JSON.stringify({ results: [{ id: "m1", memory: "Uses Neovim", score: 0.91 }] }),
        { status: 200 },
      );
    }) as typeof fetch;

    const searchTool = mem0Node?.supply?.({
      config: { ...baseConfig(), operation: "searchAsTool", limit: 3 },
      credential: cloudCredential,
      signal,
      scope: {},
      sandbox: null,
      tables: null,
      node: { id: "n1", name: "User Memory Search" },
    }) as { spec: { name: string }; call(input: unknown, signal?: AbortSignal): Promise<unknown> };

    assert.equal(searchTool.spec.name, "User_Memory_Search");
    const found = await searchTool.call({ query: "editor" }, signal);
    assert.equal(Array.isArray(found), true);
    assert.equal(calls[0]?.url, "https://api.mem0.ai/v3/memories/search/");

    const saveTool = mem0Node?.supply?.({
      config: { ...baseConfig(), operation: "saveAsTool" },
      credential: cloudCredential,
      signal,
      scope: {},
      sandbox: null,
      tables: null,
      node: { id: "n2", name: "Save User Fact" },
    }) as { spec: { name: string }; call(input: unknown, signal?: AbortSignal): Promise<unknown> };

    assert.equal(saveTool.spec.name, "Save_User_Fact");
    await saveTool.call({ content: "Prefers TypeScript" }, signal);
    assert.equal(calls[1]?.url, "https://api.mem0.ai/v3/memories/add/");
    const saveBody = calls[1]?.body as { messages?: unknown } | undefined;
    assert.deepEqual(saveBody?.messages, [{ role: "user", content: "Prefers TypeScript" }]);
  });
});
