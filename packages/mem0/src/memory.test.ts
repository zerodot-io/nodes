// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Mem0Call } from "./api";
import { nodes } from "./index";
import { formatMemoriesAsMessages, MEMORY_KIND, mem0Memory, toMem0Messages } from "./memory";

const signal = new AbortController().signal;
const memoryNode = nodes.find((entry) => entry.type === "mem0.memory");

describe("mem0.memory", () => {
  it("is a supply node of kind ai.memory", () => {
    assert.ok(memoryNode);
    assert.equal(memoryNode.supplies, MEMORY_KIND);
    assert.deepEqual(memoryNode.ports, { in: [], out: [] });
    assert.deepEqual(memoryNode.credentialTypes, ["mem0.api"]);
  });

  it("validates credential and scope on supply", () => {
    assert.throws(
      () =>
        memoryNode?.supply?.({
          config: {
            userId: "",
            agentId: "",
            runId: "",
            appId: "",
            searchQuery: "",
            limit: 10,
            infer: true,
            timeoutMs: 30_000,
          },
          credential: null,
          signal,
          scope: {},
          sandbox: null,
          tables: null,
          node: { id: "m1", name: "Mem0 Memory" },
        }),
      /Mem0 credential/,
    );

    assert.throws(
      () =>
        memoryNode?.supply?.({
          config: {
            userId: "",
            agentId: "",
            runId: "",
            appId: "",
            searchQuery: "",
            limit: 10,
            infer: true,
            timeoutMs: 30_000,
          },
          credential: { type: "mem0.api", data: { deployment: "cloud", apiKey: "m0-k" } },
          signal,
          scope: {},
          sandbox: null,
          tables: null,
          node: { id: "m1", name: "Mem0 Memory" },
        }),
      /at least one/,
    );
  });

  it("loads via list when searchQuery is empty and via search when provided", async () => {
    const calls: Mem0Call[] = [];
    const run = async (call: Mem0Call) => {
      calls.push(call);
      return { results: [{ id: "1", memory: "Lives in Berlin" }] };
    };

    const listMem = mem0Memory(run, {
      deployment: "cloud",
      scope: { user_id: "u1" },
      limit: 5,
      infer: true,
    });
    const listMessages = await listMem.load();
    assert.equal(calls[0]?.path, "/v3/memories/");
    assert.equal(listMessages.length, 2);
    assert.match(listMessages[0]?.content ?? "", /Lives in Berlin/);

    const searchMem = mem0Memory(run, {
      deployment: "cloud",
      scope: { user_id: "u1" },
      searchQuery: "where does user live",
      limit: 5,
      infer: true,
    });
    await searchMem.load();
    assert.equal(calls[1]?.path, "/v3/memories/search/");
    assert.equal(calls[1]?.body?.query, "where does user live");
  });

  it("returns empty messages when no memories exist", () => {
    assert.deepEqual(formatMemoriesAsMessages([]), []);
  });

  it("saves only non-empty user and assistant messages, skipping tool turns", async () => {
    const calls: Mem0Call[] = [];
    const mem = mem0Memory(
      async (call) => {
        calls.push(call);
        return { event_id: "e1" };
      },
      { deployment: "cloud", scope: { user_id: "u1" }, limit: 10, infer: true },
    );

    const prepared = toMem0Messages([
      { role: "user", content: "My dog is named Max" },
      { role: "assistant", content: "", toolCalls: [{ id: "t1", name: "lookup", input: {} }] },
      { role: "tool", toolCallId: "t1", name: "lookup", content: "{}" },
      { role: "assistant", content: "Got it, Max!" },
    ]);
    assert.deepEqual(prepared, [
      { role: "user", content: "My dog is named Max" },
      { role: "assistant", content: "Got it, Max!" },
    ]);

    await mem.save([
      { role: "user", content: "My dog is named Max" },
      { role: "tool", toolCallId: "t1", name: "lookup", content: "{}" },
      { role: "assistant", content: "Got it, Max!" },
    ]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.path, "/v3/memories/add/");
    assert.deepEqual(calls[0]?.body?.messages, prepared);

    await mem.clear();
    assert.equal(calls[1]?.method, "DELETE");
    assert.equal(calls[1]?.path, "/v1/memories/");
  });
});
