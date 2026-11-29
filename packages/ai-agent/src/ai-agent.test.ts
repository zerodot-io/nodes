// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, it, mock } from "node:test";
import { chatModelOf } from "@zerodot/ai-core";
import type { NodeDefinition, NodeRunContext, SupplyContext } from "@zerodot/node-sdk";
import { z } from "zod";
import { credentialTypes as aiCredentialTypes } from "../../ai/src/index";
import { resultText, runAgent } from "./agent";
import { credentialTypes, nodes } from "./index";
import {
  bufferMemory,
  clearBuffers,
  type KeyValueLists,
  kvMemory,
  readMessages,
  tableMemory,
} from "./memory";
import type { Embeddings } from "./rag";
import type { ChatModel, Memory, Message, ModelTurn, Tool } from "./types";

const signal = new AbortController().signal;
// Built at run time, so secret scanners do not flag a fake key.
const KEY = `sk-${"test".repeat(8)}`;
const find = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};
const def = find("agent.run");

afterEach(() => mock.restoreAll());

type Call = { url: string; body: Record<string, unknown> };

/** Answers the model calls in order, and keeps the bodies. */
function mockFetch(answers: unknown[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init.body ?? "{}")) });
    return new Response(JSON.stringify(answers[calls.length - 1] ?? {}), { status: 200 });
  });
  return calls;
}

const turn = (text: string, toolCalls: ModelTurn["toolCalls"] = []): ModelTurn => ({
  text,
  toolCalls,
  finishReason: toolCalls.length > 0 ? "tool_calls" : "stop",
  usage: { inputTokens: 10, outputTokens: 5 },
});

/** A model that gives the turns in order, and keeps the messages of each call. */
function fakeModel(turns: ModelTurn[]) {
  const seen: Message[][] = [];
  const model: ChatModel = {
    async chat(request) {
      seen.push(request.messages);
      return turns[seen.length - 1] ?? turn("done");
    },
  };
  return { model, seen };
}

const echo: Tool = {
  spec: { name: "echo", description: "Echo", inputSchema: { type: "object" } },
  call: async (input) => ({ echoed: input }),
};

const agentOptions = {
  system: undefined,
  prompt: "hi",
  previous: [],
  maxIterations: 5,
  maxResultChars: 1000,
  signal,
};

describe("credentials", () => {
  it("are the same as the ones of @zerodot/ai", () => {
    const shape = (list: typeof credentialTypes) =>
      list.map((type) => ({
        type: type.type,
        label: type.label,
        secretFields: type.secretFields,
        icon: type.icon,
        iconUrl: type.iconUrl,
        fields: z.toJSONSchema(type.fields),
      }));
    assert.deepEqual(
      shape(credentialTypes.filter((type) => type.type !== "cohere")),
      shape(aiCredentialTypes),
    );
  });
});

describe("runAgent", () => {
  it("calls a tool, gives the result to the model, and returns the answer", async () => {
    const { model, seen } = fakeModel([
      turn("", [{ id: "c1", name: "echo", input: { a: 1 } }]),
      turn("The answer"),
    ]);
    const result = await runAgent({ ...agentOptions, model, tools: [echo] });
    assert.equal(result.output, "The answer");
    assert.equal(result.finishReason, "stop");
    assert.deepEqual(result.steps, [
      { tool: "echo", input: { a: 1 }, result: '{"echoed":{"a":1}}', error: false },
    ]);
    assert.deepEqual(result.usage, { inputTokens: 20, outputTokens: 10 });
    assert.deepEqual(seen[1]?.at(-1), {
      role: "tool",
      toolCallId: "c1",
      name: "echo",
      content: '{"echoed":{"a":1}}',
    });
    assert.equal(result.history.length, 4);
  });

  it("gives a tool error and an unknown tool to the model", async () => {
    const failing: Tool = {
      spec: { name: "bad", description: "Fails", inputSchema: { type: "object" } },
      call: async () => {
        throw new Error("no such user");
      },
    };
    const { model } = fakeModel([
      turn("", [
        { id: "c1", name: "bad", input: {} },
        { id: "c2", name: "missing", input: {} },
      ]),
      turn("Sorry"),
    ]);
    const result = await runAgent({ ...agentOptions, model, tools: [failing] });
    assert.deepEqual(
      result.steps.map((step) => [step.tool, step.result, step.error]),
      [
        ["bad", "Error: no such user", true],
        ["missing", 'Error: There is no tool "missing"', true],
      ],
    );
    assert.equal(result.output, "Sorry");
  });

  it("stops at the limit of model calls", async () => {
    const call = { id: "c", name: "echo", input: {} };
    const { model, seen } = fakeModel([turn("a", [call]), turn("b", [call]), turn("c", [call])]);
    const result = await runAgent({ ...agentOptions, model, tools: [echo], maxIterations: 2 });
    assert.equal(seen.length, 2);
    assert.equal(result.finishReason, "max_iterations");
    assert.equal(result.output, "b");
  });

  it("runs at most 3 tools at the same time, and keeps their order", async () => {
    let running = 0;
    let most = 0;
    const slow: Tool = {
      spec: { name: "slow", description: "Slow", inputSchema: { type: "object" } },
      call: async (input) => {
        running++;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running--;
        return input;
      },
    };
    const calls = [1, 2, 3, 4, 5].map((n) => ({ id: `c${n}`, name: "slow", input: n }));
    const { model, seen } = fakeModel([turn("", calls), turn("ok")]);
    await runAgent({ ...agentOptions, model, tools: [slow] });
    assert.equal(most, 3);
    const results = (seen[1] ?? []).filter((message) => message.role === "tool");
    assert.deepEqual(
      results.map((message) => message.content),
      ["1", "2", "3", "4", "5"],
    );
  });

  it("stops when the run stops", async () => {
    const controller = new AbortController();
    const stopper: Tool = {
      ...echo,
      call: async () => {
        controller.abort(new Error("The run stopped"));
        throw new Error("aborted");
      },
    };
    const { model } = fakeModel([turn("", [{ id: "c", name: "echo", input: {} }])]);
    await assert.rejects(
      runAgent({ ...agentOptions, model, tools: [stopper], signal: controller.signal }),
      /The run stopped/,
    );
  });

  it("cuts a long result", () => {
    const text = resultText("x".repeat(150), 100);
    assert.ok(text.startsWith("x".repeat(100)));
    assert.match(text, /It had 150 characters/);
  });
});

describe("chat models", () => {
  const history: Message[] = [
    { role: "user", content: "hi" },
    { role: "assistant", content: "", toolCalls: [{ id: "c1", name: "echo", input: { a: 1 } }] },
    { role: "tool", toolCallId: "c1", name: "echo", content: "1" },
    { role: "tool", toolCallId: "c2", name: "echo", content: "boom", isError: true },
  ];
  const request = {
    system: "Be brief",
    messages: history,
    tools: [echo.spec],
  };

  it("OpenAI: sends tool calls and results, and reads an answer", async () => {
    const calls = mockFetch([
      {
        choices: [
          {
            index: 0,
            finish_reason: "tool_calls",
            message: {
              content: null,
              tool_calls: [
                { id: "c3", type: "function", function: { name: "echo", arguments: '{"b":2}' } },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 7, completion_tokens: 3 },
      },
    ]);
    const access = {
      provider: "openai" as const,
      apiKey: KEY,
      baseUrl: "https://api.openai.com/v1",
    };
    const answer = await chatModelOf(access, {
      model: "gpt-6.1-terra",
      maxTokens: undefined,
      temperature: 0.2,
      timeoutMs: 5000,
    }).chat(request, signal);
    assert.deepEqual(answer.toolCalls, [{ id: "c3", name: "echo", input: { b: 2 } }]);
    assert.deepEqual(answer.usage, { inputTokens: 7, outputTokens: 3 });
    const body = calls[0]?.body ?? {};
    assert.equal(calls[0]?.url, "https://api.openai.com/v1/chat/completions");
    assert.deepEqual(body.messages, [
      // The AI SDK sends the system prompt with the newer role of OpenAI.
      { role: "developer", content: "Be brief" },
      { role: "user", content: "hi" },
      {
        role: "assistant",
        content: null,
        tool_calls: [
          { id: "c1", type: "function", function: { name: "echo", arguments: '{"a":1}' } },
        ],
      },
      { role: "tool", tool_call_id: "c1", content: "1" },
      { role: "tool", tool_call_id: "c2", content: '{"error":"boom"}' },
    ]);
    assert.deepEqual(body.tools, [
      {
        type: "function",
        function: { name: "echo", description: "Echo", parameters: { type: "object" } },
      },
    ]);
  });

  it("Anthropic: puts tool results in one user turn, and sends raw content back", async () => {
    const raw = [
      { type: "thinking", thinking: "…", signature: "sig" },
      { type: "tool_use", id: "c1", name: "echo", input: { a: 1 } },
    ];
    const calls = mockFetch([
      {
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-5-5",
        content: [{ type: "text", text: "Done" }],
        stop_reason: "end_turn",
        usage: { input_tokens: 5, output_tokens: 1 },
      },
    ]);
    const access = {
      provider: "anthropic" as const,
      apiKey: KEY,
      baseUrl: "https://api.anthropic.com",
    };
    const messages: Message[] = [
      history[0] as Message,
      {
        role: "assistant",
        content: "",
        toolCalls: [{ id: "c1", name: "echo", input: { a: 1 } }],
        raw: { provider: "anthropic", content: raw },
      },
      ...history.slice(2),
    ];
    const answer = await chatModelOf(access, {
      model: "claude-sonnet-5-5",
      maxTokens: undefined,
      temperature: undefined,
      timeoutMs: 5000,
    }).chat({ ...request, messages }, signal);
    assert.equal(answer.text, "Done");
    assert.equal(answer.finishReason, "stop");
    const body = calls[0]?.body ?? {};
    assert.equal(body.max_tokens, 4096);
    assert.deepEqual(body.system, [{ type: "text", text: "Be brief" }]);
    assert.deepEqual(body.messages, [
      { role: "user", content: [{ type: "text", text: "hi" }] },
      { role: "assistant", content: raw },
      {
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: "c1", content: "1" },
          { type: "tool_result", tool_use_id: "c2", content: "boom", is_error: true },
        ],
      },
    ]);
  });

  it("Gemini: sends function responses, and reads function calls", async () => {
    const calls = mockFetch([
      {
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [{ functionCall: { name: "echo", args: { c: 3 } }, thoughtSignature: "s" }],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 2, thoughtsTokenCount: 1 },
      },
    ]);
    const access = {
      provider: "gemini" as const,
      apiKey: KEY,
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    };
    const answer = await chatModelOf(access, {
      model: "gemini-3.8-flash",
      maxTokens: undefined,
      temperature: 0.2,
      timeoutMs: 5000,
    }).chat(request, signal);
    // Gemini gives no call id, so the AI SDK makes one.
    assert.equal(answer.toolCalls.length, 1);
    assert.match(answer.toolCalls[0]?.id ?? "", /^\w+$/);
    assert.deepEqual({ ...answer.toolCalls[0], id: "" }, { id: "", name: "echo", input: { c: 3 } });
    assert.equal(answer.finishReason, "tool_calls");
    assert.deepEqual(answer.usage, { inputTokens: 4, outputTokens: 3 });
    // The raw parts keep the thought signature, to send it back after the tool call.
    const id = answer.toolCalls[0]?.id;
    assert.equal(answer.raw?.provider, "ai-sdk:gemini");
    assert.deepEqual(answer.raw?.content, [
      {
        type: "tool-call",
        toolCallId: id,
        toolName: "echo",
        input: { c: 3 },
        providerExecuted: undefined,
        providerOptions: { google: { thoughtSignature: "s" } },
      },
    ]);
    const body = calls[0]?.body ?? {};
    assert.match(calls[0]?.url ?? "", /models\/gemini-3\.8-flash:generateContent$/);
    assert.deepEqual(body.contents, [
      { role: "user", parts: [{ text: "hi" }] },
      {
        role: "model",
        parts: [
          {
            functionCall: { id: "c1", name: "echo", args: { a: 1 } },
            // A call without a signature, such as one from another provider, skips the check.
            thoughtSignature: "skip_thought_signature_validator",
          },
        ],
      },
      {
        role: "user",
        parts: [
          {
            functionResponse: {
              id: "c1",
              name: "echo",
              response: { name: "echo", content: "1" },
            },
          },
          {
            functionResponse: {
              id: "c2",
              name: "echo",
              response: { name: "echo", error: "boom" },
            },
          },
        ],
      },
    ]);
  });
});

describe("messages", () => {
  it("reads messages from JSON or a list, and rejects bad items", () => {
    assert.deepEqual(readMessages('[{"role":"user","content":"hi"}]', "history"), [
      { role: "user", content: "hi" },
    ]);
    assert.deepEqual(readMessages(undefined, "history"), []);
    assert.throws(() => readMessages([{ role: "system", content: "x" }], "history"), /"role"/);
    assert.throws(() => readMessages([{ role: "tool", content: "x" }], "history"), /toolCallId/);
  });
});

type TableStore = NonNullable<NodeRunContext<unknown>["tables"]>;

/** A table store in memory. Each row gets a later createdAt. */
function fakeTables() {
  const rows: Record<string, unknown>[] = [];
  let clock = 0;
  const matches = (row: Record<string, unknown>, filter: unknown): boolean => {
    const f = filter as { and?: unknown[]; field?: string; op?: string; value?: unknown };
    if (f.and) return f.and.every((part) => matches(row, part));
    const value = row[f.field ?? ""];
    if (f.op === "eq") return value === f.value;
    if (f.op === "lt") return String(value) < String(f.value);
    throw new Error(`no op ${f.op}`);
  };
  const store = {
    async insert(_table: string, added: Record<string, unknown>[]) {
      const made = added.map((row) => ({
        id: String(clock + 1),
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, clock++)).toISOString(),
        updatedAt: "",
        ...row,
      }));
      rows.push(...made);
      return made;
    },
    // The cursor is the offset, so a small limit reads many pages.
    async query(
      _table: string,
      query: {
        filter?: unknown;
        limit?: number;
        cursor?: string | null;
        sort?: { direction: string }[];
      },
    ) {
      const asc = query.sort?.[0]?.direction === "asc";
      const all = rows
        .filter((row) => matches(row, query.filter))
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) * (asc ? 1 : -1));
      const start = Number(query.cursor ?? 0);
      const end = start + (query.limit ?? all.length);
      return { rows: all.slice(start, end), nextCursor: end < all.length ? String(end) : null };
    },
    async update(_table: string, input: { filter?: unknown; set?: Record<string, unknown> }) {
      const changed = rows.filter((row) => matches(row, input.filter));
      for (const row of changed) Object.assign(row, input.set);
      return { count: changed.length, rows: changed };
    },
    async delete(_table: string, input: { filter?: unknown }) {
      const before = rows.length;
      for (let index = rows.length - 1; index >= 0; index--) {
        if (matches(rows[index] ?? {}, input.filter)) rows.splice(index, 1);
      }
      return { count: before - rows.length };
    },
  } as unknown as TableStore;
  return { store, rows };
}

describe("table memory", () => {
  it("loads the last turns, oldest first, and deletes older turns", async () => {
    const { store, rows } = fakeTables();
    const memory = tableMemory(store, "chat", "s1", 2, true);
    for (const text of ["one", "two", "three"]) {
      await memory.save([{ role: "user", content: text }]);
    }
    await tableMemory(store, "chat", "s2", 2, true).save([{ role: "user", content: "other" }]);
    assert.deepEqual(await memory.load(), [
      { role: "user", content: "two" },
      { role: "user", content: "three" },
    ]);
    assert.equal(rows.length, 3);
  });
});

describe("buffer memory", () => {
  const user = (content: string): Message => ({ role: "user", content });
  afterEach(clearBuffers);

  it("loads the last turns of the session, oldest first", async () => {
    const memory = bufferMemory("s1", 2);
    for (const text of ["one", "two", "three"]) await memory.save([user(text)]);
    await bufferMemory("s2", 2).save([user("other")]);
    assert.deepEqual(await memory.load(), [user("two"), user("three")]);
    assert.deepEqual(await bufferMemory("s1", 10).loadAll(), [
      user("one"),
      user("two"),
      user("three"),
    ]);
  });

  it("deletes the last messages without an open tool call, or all of them", async () => {
    const memory = bufferMemory("s1", 10);
    await memory.save([user("one")]);
    await memory.save([
      user("find"),
      { role: "assistant", content: "", toolCalls: [{ id: "c1", name: "find", input: {} }] },
      { role: "tool", toolCallId: "c1", name: "find", content: "Ada" },
    ]);
    await memory.deleteLast(1);
    assert.deepEqual(await memory.loadAll(), [user("one"), user("find")]);
    await memory.clear();
    assert.deepEqual(await memory.load(), []);
  });

  it("is a supply node that needs a session ID and keeps turns between runs", async () => {
    await assert.rejects(async () => supplyOf("agent.memory.buffer", {}), /sessionId/);
    const first = (await supplyOf("agent.memory.buffer", { sessionId: "chat" })) as Memory;
    await first.save([user("hi")]);
    const next = (await supplyOf("agent.memory.buffer", { sessionId: "chat" })) as Memory;
    assert.deepEqual(await next.load(), [user("hi")]);
  });
});

/** A key-value store of lists, as zerodot gives it from node SDK 1.6. */
function fakeKv() {
  const lists = new Map<string, string[]>();
  const range = (items: string[], start = 0, stop = -1) => {
    const from = start < 0 ? Math.max(items.length + start, 0) : start;
    const to = stop < 0 ? items.length + stop : stop;
    return items.slice(from, to + 1);
  };
  const kv: KeyValueLists = {
    async delete(key) {
      lists.delete(key);
    },
    async listPush(key, values, options) {
      lists.set(key, [...(lists.get(key) ?? []), ...values].slice(-(options?.maxItems ?? 1000)));
    },
    async listRange(key, start, stop) {
      return range(lists.get(key) ?? [], start, stop);
    },
    async listReplace(key, values) {
      if (values.length === 0) lists.delete(key);
      else lists.set(key, values);
    },
  };
  return { kv, lists };
}

describe("kv memory", () => {
  const user = (content: string): Message => ({ role: "user", content });

  it("keeps the turns of the session in the key-value store", async () => {
    const { kv, lists } = fakeKv();
    const memory = kvMemory(kv, "s1", 2);
    for (const text of ["one", "two", "three"]) await memory.save([user(text)]);
    await kvMemory(kv, "s2", 2).save([user("other")]);
    assert.deepEqual(await memory.load(), [user("two"), user("three")]);
    assert.deepEqual(await memory.loadAll(), [user("one"), user("two"), user("three")]);
    assert.deepEqual([...lists.keys()], ["memory:s1", "memory:s2"]);
  });

  it("deletes the last messages without an open tool call, or all of them", async () => {
    const { kv } = fakeKv();
    const memory = kvMemory(kv, "s1", 10);
    await memory.save([user("one")]);
    await memory.save([
      user("find"),
      { role: "assistant", content: "", toolCalls: [{ id: "c1", name: "find", input: {} }] },
      { role: "tool", toolCallId: "c1", name: "find", content: "Ada" },
    ]);
    await memory.deleteLast(1);
    assert.deepEqual(await memory.loadAll(), [user("one"), user("find")]);
    await memory.clear();
    assert.deepEqual(await memory.load(), []);
  });

  it("is what the supply node gives when zerodot has a key-value store", async () => {
    const { kv, lists } = fakeKv();
    const extra = { kv } as Partial<SupplyContext<unknown>>;
    const memory = (await supplyOf("agent.memory.buffer", { sessionId: "chat" }, extra)) as Memory;
    await memory.save([user("hi")]);
    assert.deepEqual(lists.get("memory:chat"), [JSON.stringify([user("hi")])]);
  });
});

type Credential = { type: string; data: Record<string, unknown> };

/** Builds the value of a supply node, as the engine does before the parent runs. */
async function supplyOf(
  type: string,
  config: Record<string, unknown>,
  extra: Partial<SupplyContext<unknown>> & { credential?: Credential | null } = {},
): Promise<unknown> {
  const node = find(type);
  if (!node.supply) throw new Error(`${type} is not a supply node`);
  return node.supply({
    config: node.config.parse({ ...(node.defaultConfig as Record<string, unknown>), ...config }),
    credential: null,
    signal,
    scope: {},
    sandbox: null,
    tables: null,
    node: { id: "s1", name: type },
    ...extra,
  });
}

const openaiAnswer = (message: Record<string, unknown>) => ({
  choices: [
    {
      index: 0,
      finish_reason: message.tool_calls ? "tool_calls" : "stop",
      message: {
        role: "assistant",
        ...message,
        // A real answer marks each tool call as a function. The AI SDK checks it.
        ...(Array.isArray(message.tool_calls)
          ? { tool_calls: message.tool_calls.map((call) => ({ type: "function", ...call })) }
          : {}),
      },
    },
  ],
  usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
});

const openaiModel = () =>
  supplyOf("agent.model.openai", {}, { credential: { type: "ai.openai", data: { apiKey: KEY } } });

const runAgentNode = async (
  config: Record<string, unknown>,
  supplies: Record<string, unknown> | undefined,
) =>
  def.run({
    config: def.config.parse({ ...(def.defaultConfig as Record<string, unknown>), ...config }),
    input: {},
    credential: null,
    signal,
    scope: {},
    sandbox: null,
    tables: null,
    supplies,
  });

describe("supply nodes", () => {
  it("are supply nodes of the agent kinds, and the agent has the three ports", () => {
    const kinds = Object.fromEntries(
      nodes.filter((node) => node.supplies).map((node) => [node.type, node.supplies]),
    );
    assert.deepEqual(kinds, {
      "agent.model.openai": "ai.model",
      "agent.model.anthropic": "ai.model",
      "agent.model.gemini": "ai.model",
      "agent.model.mistral": "ai.model",
      "agent.model.groq": "ai.model",
      "agent.model.xai": "ai.model",
      "agent.model.deepseek": "ai.model",
      "agent.model.bedrock": "ai.model",
      "agent.model.vertex": "ai.model",
      "agent.model.compatible": "ai.model",
      "agent.model.openrouter": "ai.model",
      "agent.model.ollama": "ai.model",
      "agent.model.azure": "ai.model",
      "agent.embedding.openai": "ai.embedding",
      "agent.embedding.gemini": "ai.embedding",
      "agent.embedding.mistral": "ai.embedding",
      "agent.embedding.bedrock": "ai.embedding",
      "agent.embedding.vertex": "ai.embedding",
      "agent.embedding.compatible": "ai.embedding",
      "agent.embedding.ollama": "ai.embedding",
      "agent.embedding.azure": "ai.embedding",
      "agent.splitter.recursive": "ai.textSplitter",
      "agent.splitter.character": "ai.textSplitter",
      "agent.splitter.token": "ai.textSplitter",
      "agent.document.default": "ai.document",
      "agent.reranker.cohere": "ai.reranker",
      "agent.memory.buffer": "ai.memory",
      "agent.memory.table": "ai.memory",
      "agent.tool.workflow": "ai.tool",
      "agent.tool.mcp": "ai.tool",
      "agent.tool.code": "ai.tool",
      "agent.tool.vectorStore": "ai.tool",
    });
    assert.deepEqual(
      def.supplyPorts?.map((port) => [port.name, port.kind, port.required ?? false]),
      [
        ["model", "ai.model", true],
        ["memory", "ai.memory", false],
        ["tools", "ai.tool", false],
      ],
    );
  });

  it("a chat model needs the credential of its provider, and sends its settings", async () => {
    await assert.rejects(supplyOf("agent.model.gemini", {}), /credential for Gemini/);
    const calls = mockFetch([openaiAnswer({ content: "ok" })]);
    const model = await supplyOf(
      "agent.model.compatible",
      { model: "llama4", maxTokens: 50, temperature: 0.3 },
      { credential: { type: "ai.compatible", data: { baseUrl: "https://llm.test/v1" } } },
    );
    await (model as ChatModel).chat(
      { system: undefined, messages: [{ role: "user", content: "hi" }], tools: [] },
      signal,
    );
    assert.equal(calls[0]?.url, "https://llm.test/v1/chat/completions");
    assert.equal(calls[0]?.body.model, "llama4");
    assert.equal(calls[0]?.body.max_tokens, 50);
    assert.equal(calls[0]?.body.temperature, 0.3);
  });

  it("each new chat model sends a turn with tools to its provider", async () => {
    type Cred = { type: string; data: Record<string, unknown> };
    const cases: [string, Record<string, unknown>, Cred, string][] = [
      [
        "agent.model.groq",
        {},
        { type: "ai.groq", data: { apiKey: KEY } },
        "https://api.groq.com/openai/v1/chat/completions",
      ],
      [
        "agent.model.openrouter",
        { model: "openai/gpt-6.1-terra" },
        { type: "ai.openrouter", data: { apiKey: KEY } },
        "https://openrouter.ai/api/v1/chat/completions",
      ],
      [
        "agent.model.ollama",
        { model: "qwen3" },
        { type: "ai.ollama", data: {} },
        "http://localhost:11434/v1/chat/completions",
      ],
      [
        "agent.model.deepseek",
        {},
        { type: "ai.deepseek", data: { apiKey: KEY } },
        "https://api.deepseek.com/chat/completions",
      ],
    ];
    for (const [type, config, credential, url] of cases) {
      const call = { id: "c1", function: { name: "echo", arguments: "{}" } };
      const calls = mockFetch([openaiAnswer({ content: null, tool_calls: [call] })]);
      const model = (await supplyOf(type, config, { credential })) as ChatModel;
      const answer = await model.chat(
        { system: "Be brief", messages: [{ role: "user", content: "hi" }], tools: [echo.spec] },
        signal,
      );
      assert.equal(calls[0]?.url, url, type);
      assert.deepEqual(answer.toolCalls, [{ id: "c1", name: "echo", input: {} }], type);
      assert.equal((calls[0]?.body.tools as unknown[] | undefined)?.length, 1, type);
    }
    await assert.rejects(
      supplyOf(
        "agent.model.azure",
        {},
        { credential: { type: "ai.azure", data: { apiKey: KEY, resourceName: "r" } } },
      ),
      /"model"/,
    );
  });

  it("a workflow tool checks its name and needs runWorkflow", async () => {
    await assert.rejects(
      supplyOf("agent.tool.workflow", { name: "bad name", description: "d", workflowId: "w" }),
      /"name" must have/,
    );
    await assert.rejects(
      supplyOf("agent.tool.workflow", { name: "find", description: "d", workflowId: "w" }),
      /cannot run workflows/,
    );
  });
});

describe("embeddings", () => {
  const vector = (seed: number) => [seed, seed + 0.5];

  it("OpenAI: sends texts in batches, and keeps their order", async () => {
    const texts = Array.from({ length: 300 }, (_, index) => `t${index}`);
    const answerOf = (from: number, count: number) => ({
      data: Array.from({ length: count }, (_, index) => ({
        index,
        embedding: vector(from + index),
      })),
    });
    const calls = mockFetch([answerOf(0, 256), answerOf(256, 44)]);
    const embeddings = (await supplyOf(
      "agent.embedding.openai",
      { model: "text-embedding-3-large" },
      { credential: { type: "ai.openai", data: { apiKey: KEY } } },
    )) as Embeddings;
    const vectors = await embeddings.embed(texts, "document", signal);
    assert.equal(calls.length, 2);
    assert.equal(calls[0]?.url, "https://api.openai.com/v1/embeddings");
    assert.equal(calls[0]?.body.model, "text-embedding-3-large");
    assert.equal((calls[0]?.body.input as string[] | undefined)?.length, 256);
    assert.equal(calls[0]?.body.dimensions, undefined);
    assert.equal(vectors.length, 300);
    assert.deepEqual(vectors[0], vector(0));
    assert.deepEqual(vectors[299], vector(299));
  });

  it("Gemini: sends the task type and the dimensions, and checks the length", async () => {
    const calls = mockFetch([
      { embedding: { values: [1, 2] } },
      { embedding: { values: [1, 2, 3] } },
    ]);
    const embeddings = (await supplyOf(
      "agent.embedding.gemini",
      { dimensions: 2 },
      { credential: { type: "ai.gemini", data: { apiKey: KEY } } },
    )) as Embeddings;
    assert.equal(embeddings.dimensions, 2);
    assert.deepEqual(await embeddings.embed(["q"], "query", signal), [[1, 2]]);
    assert.equal(
      calls[0]?.url,
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent",
    );
    assert.deepEqual(calls[0]?.body, {
      model: "models/gemini-embedding-2",
      content: { parts: [{ text: "q" }] },
      taskType: "RETRIEVAL_QUERY",
      outputDimensionality: 2,
    });
    await assert.rejects(embeddings.embed(["d"], "document", signal), /3 dimensions, not 2/);
  });

  it("a compatible service needs a model, and an answer needs a vector for each text", async () => {
    const credential = { type: "ai.compatible", data: { baseUrl: "http://localhost:11434/v1" } };
    await assert.rejects(supplyOf("agent.embedding.compatible", {}, { credential }), /"model"/);
    const calls = mockFetch([{ data: [{ index: 0, embedding: [1] }] }]);
    const embeddings = (await supplyOf(
      "agent.embedding.compatible",
      { model: "nomic-embed-text" },
      { credential },
    )) as Embeddings;
    await assert.rejects(embeddings.embed(["a", "b"], "document", signal), /Expected 2 embeddings/);
    assert.equal(calls[0]?.url, "http://localhost:11434/v1/embeddings");
  });
});

describe("agent.run", () => {
  it("needs a prompt and a chat model", async () => {
    await assert.rejects(runAgentNode({ prompt: " " }, {}), /needs "prompt"/);
    await assert.rejects(runAgentNode({ prompt: "x" }, undefined), /Connect a chat model/);
    await assert.rejects(runAgentNode({ prompt: "x" }, { model: {} }), /Connect a chat model/);
  });

  it("runs a workflow tool and keeps the turn in memory", async () => {
    const calls = mockFetch([
      openaiAnswer({
        content: null,
        tool_calls: [{ id: "c1", function: { name: "find", arguments: '{"email":"a@b.c"}' } }],
      }),
      openaiAnswer({ content: "Ada" }),
    ]);
    const runs: unknown[] = [];
    const runWorkflow: NonNullable<NodeRunContext<unknown>["runWorkflow"]> = async (
      source,
      input,
    ) => {
      runs.push({ source, input });
      return { name: "Ada" };
    };
    const { store, rows } = fakeTables();
    const result = await runAgentNode(
      { prompt: "Who is a@b.c?" },
      {
        model: await openaiModel(),
        memory: await supplyOf(
          "agent.memory.table",
          { table: "chat", sessionId: "s1" },
          { tables: store },
        ),
        tools: [
          await supplyOf(
            "agent.tool.workflow",
            { name: "find", description: "Find a customer", workflowId: "wf1" },
            { runWorkflow },
          ),
        ],
      },
    );
    assert.deepEqual(runs, [
      { source: { kind: "database", workflowId: "wf1" }, input: { email: "a@b.c" } },
    ]);
    assert.equal((result.data as { output: string }).output, "Ada");
    assert.equal(rows.length, 1);
    assert.equal(readMessages(rows[0]?.messages, "messages").length, 4);
    // The function schema of a tool without one accepts any object.
    const tools = calls[0]?.body.tools as { function: { parameters: unknown } }[];
    assert.deepEqual(tools[0]?.function.parameters, {
      type: "object",
      properties: {},
      additionalProperties: true,
    });
  });

  it("uses the previous messages before the prompt", async () => {
    const calls = mockFetch([openaiAnswer({ content: "Again" })]);
    await runAgentNode(
      { prompt: "and now?", history: [{ role: "user", content: "before" }] },
      { model: await openaiModel(), tools: [] },
    );
    assert.deepEqual(calls[0]?.body.messages, [
      { role: "user", content: "before" },
      { role: "user", content: "and now?" },
    ]);
  });

  it("rejects two tools with the same name, and a value that is not a tool", async () => {
    const model = await openaiModel();
    await assert.rejects(
      runAgentNode({ prompt: "x" }, { model, tools: [echo, echo] }),
      /Two tools/,
    );
    await assert.rejects(
      runAgentNode({ prompt: "x" }, { model, tools: [{}] }),
      /does not give a tool/,
    );
  });

  it("opens an MCP toolset, calls its tools, and closes it", async () => {
    const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
    const { WebStandardStreamableHTTPServerTransport } = await import(
      "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
    );
    const bodies: Call[] = [];
    let modelCalls = 0;
    const answers = [
      openaiAnswer({
        content: null,
        tool_calls: [{ id: "c1", function: { name: "docs__shout", arguments: '{"text":"hi"}' } }],
      }),
      openaiAnswer({ content: "HI" }),
    ];
    const headers: string[] = [];
    mock.method(globalThis, "fetch", async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("https://api.openai.com")) {
        bodies.push({ url, body: JSON.parse(String(init?.body)) });
        return new Response(JSON.stringify(answers[modelCalls++]), { status: 200 });
      }
      // A new MCP server for each request, without a session.
      const server = new McpServer({ name: "fake", version: "1" });
      server.registerTool(
        "shout",
        { description: "Shout", inputSchema: { text: z.string() } },
        async (args) => ({ content: [{ type: "text", text: args.text.toUpperCase() }] }),
      );
      server.registerTool("hidden", { description: "Not listed" }, async () => ({ content: [] }));
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      await server.connect(transport);
      const request = new Request(url, init);
      headers.push(request.headers.get("authorization") ?? "");
      return transport.handleRequest(request);
    });
    const toolset = await supplyOf(
      "agent.tool.mcp",
      { url: "https://mcp.test/mcp", prefix: "docs", include: "except", toolNames: "hidden" },
      { credential: { type: "http.bearer", data: { token: "tok" } } },
    );
    let closed = 0;
    const set = toolset as { close(): Promise<void> };
    const close = set.close.bind(set);
    set.close = async () => {
      closed++;
      await close();
    };
    const result = await runAgentNode(
      { prompt: "shout hi" },
      { model: await openaiModel(), tools: [toolset] },
    );
    const sent = bodies[0]?.body.tools as { function: { name: string } }[];
    assert.deepEqual(
      sent.map((tool) => tool.function.name),
      ["docs__shout"],
    );
    const data = result.data as { output: string; steps: { result: string }[] };
    assert.equal(data.steps[0]?.result, "HI");
    assert.equal(data.output, "HI");
    assert.equal(closed, 1);
    assert.ok(headers.every((header) => header === "Bearer tok"));
  });
});

describe("agent.memory.manage", () => {
  const manager = find("agent.memory.manage");
  const user = (content: string): Message => ({ role: "user", content });
  const toolTurn: Message[] = [
    user("find a@b.c"),
    { role: "assistant", content: "", toolCalls: [{ id: "c1", name: "find", input: {} }] },
    { role: "tool", toolCallId: "c1", name: "find", content: "Ada" },
    { role: "assistant", content: "It is Ada" },
  ];

  async function setup(turns: Message[][]) {
    const { store, rows } = fakeTables();
    for (const turn of turns) await tableMemory(store, "chat", "s1", 10, false).save(turn);
    await tableMemory(store, "chat", "other", 10, false).save([user("not mine")]);
    const memory = await supplyOf(
      "agent.memory.table",
      { table: "chat", sessionId: "s1", turns: 1 },
      { tables: store },
    );
    const run = async (config: Record<string, unknown>) => {
      const result = await manager.run({
        config: manager.config.parse({
          ...(manager.defaultConfig as Record<string, unknown>),
          ...config,
        }),
        input: {},
        credential: null,
        signal,
        scope: {},
        sandbox: null,
        tables: null,
        supplies: { memory },
      });
      return (result.data as { messages: Message[] }).messages;
    };
    return { run, rows };
  }

  it("needs a memory", async () => {
    await assert.rejects(
      async () =>
        manager.run({
          config: manager.config.parse(manager.defaultConfig),
          input: {},
          credential: null,
          signal,
          scope: {},
          sandbox: null,
          tables: null,
        }),
      /Connect a memory/,
    );
  });

  it("gets all messages, or only the window, of the session", async () => {
    const { run } = await setup([[user("one")], [user("two")]]);
    assert.deepEqual(await run({ operation: "get" }), [user("one"), user("two")]);
    assert.deepEqual(await run({ operation: "get", scope: "window" }), [user("two")]);
  });

  it("adds messages, or replaces all of them", async () => {
    const { run, rows } = await setup([[user("one")]]);
    const messages = {
      values: [
        { role: "assistant", content: "hi" },
        { role: "user", content: " " },
      ],
    };
    assert.deepEqual(await run({ operation: "insert", messages }), [
      user("one"),
      { role: "assistant", content: "hi" },
    ]);
    assert.deepEqual(await run({ operation: "insert", insertMode: "override", messages }), [
      { role: "assistant", content: "hi" },
    ]);
    // The other session stays.
    assert.ok(rows.some((row) => row.sessionId === "other"));
  });

  it("deletes the last messages, and never keeps a tool call without its result", async () => {
    const { run } = await setup([[user("one")], toolTurn]);
    // Deleting the last 2 cuts the tool result, so the open tool call goes too.
    assert.deepEqual(await run({ operation: "delete", count: 2 }), [
      user("one"),
      user("find a@b.c"),
    ]);
    assert.deepEqual(await run({ operation: "delete", count: 1 }), [user("one")]);
    assert.deepEqual(await run({ operation: "delete", deleteMode: "all" }), []);
  });

  it("returns the full messages when Simplify Output is off", async () => {
    const { run } = await setup([toolTurn]);
    const messages = await run({ operation: "get", simplify: false });
    assert.deepEqual(messages[1], toolTurn[1]);
  });
});

describe("code tool", () => {
  it("a code tool runs the code in the sandbox with the input of the model", async () => {
    await assert.rejects(
      supplyOf("agent.tool.code", { name: "calc", description: "Adds" }),
      /no SANDBOX_URL/,
    );
    const seen: unknown[] = [];
    const sandbox = {
      async run(request: { code: string; scope: Record<string, unknown> }) {
        seen.push(request);
        return { sum: 3 };
      },
    } as unknown as SupplyContext<unknown>["sandbox"];
    const tool = (await supplyOf(
      "agent.tool.code",
      { name: "calc", description: "Adds", code: "return 1", inputSchema: '{"type":"object"}' },
      { sandbox, scope: { $input: { a: 1 } } },
    )) as Tool;
    assert.deepEqual(tool.spec, {
      name: "calc",
      description: "Adds",
      inputSchema: { type: "object" },
    });
    assert.deepEqual(await tool.call({ x: 1 }, signal), { sum: 3 });
    assert.deepEqual(seen, [
      { code: "return 1", scope: { $input: { a: 1 }, input: { x: 1 } }, timeoutMs: 10_000 },
    ]);
  });
});

describe("node SDK", () => {
  // The values that the node SDK 1.2 exports. A running zerodot can keep an old SDK in memory
  // after npm updates the SDK in the nodes folder, so the package uses only these at run time.
  const SDK_1_2 = new Set([
    "FORM_FIELD_TYPES",
    "POLL_MAX_ITEMS",
    "SDK_VERSION",
    "defineNode",
    "fileIcon",
    "isRecord",
    "mimeTypeOf",
    "readBinary",
    "resolveConfig",
    "resolveTemplate",
    "satisfiesSdk",
    "toBinary",
    "toItems",
  ]);

  it("uses only values of the SDK 1.2 at run time", () => {
    const dir = new URL(".", import.meta.url);
    const used = readdirSync(dir)
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
      .flatMap((file) => {
        const text = readFileSync(new URL(file, dir), "utf8");
        return [...text.matchAll(/import \{([^}]*)\} from "@zerodot\/node-sdk"/g)].flatMap(
          ([, names = ""]) =>
            names
              .split(",")
              .map((name) => name.trim())
              .filter((name) => name !== "" && !name.startsWith("type ")),
        );
      });
    assert.deepEqual(
      used.filter((name) => !SDK_1_2.has(name)),
      [],
    );
  });

  it("makes a supply node with no ports and no step", () => {
    const node = nodes.find((n) => n.type === "agent.memory.table");
    assert.deepEqual(node?.ports, { in: [], out: [] });
    assert.throws(() => node?.run({} as NodeRunContext<unknown>), /does not run as a step/);
  });
});
