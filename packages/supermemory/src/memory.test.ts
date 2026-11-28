// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SupermemoryCall } from "./api";
import { nodes } from "./index";
import { formatFactsAsMessages, MEMORY_KIND, supermemoryMemory, transcriptOf } from "./memory";

const signal = new AbortController().signal;
const memoryNode = nodes.find((entry) => entry.type === "supermemory.memory");

describe("supermemory.memory", () => {
  it("is a supply node of kind ai.memory", () => {
    assert.ok(memoryNode);
    assert.equal(memoryNode.supplies, MEMORY_KIND);
    assert.deepEqual(memoryNode.ports, { in: [], out: [] });
    assert.deepEqual(memoryNode.credentialTypes, ["supermemory.api"]);
  });

  it("validates credential and namespace on supply", () => {
    assert.throws(
      () =>
        memoryNode?.supply?.({
          config: {
            namespace: "",
            searchQuery: "",
            limit: 10,
            taskType: "memory",
            timeoutMs: 30_000,
          },
          credential: null,
          signal,
          scope: {},
          sandbox: null,
          tables: null,
          node: { id: "m1", name: "Supermemory Memory" },
        }),
      /Supermemory credential/,
    );

    assert.throws(
      () =>
        memoryNode?.supply?.({
          config: {
            namespace: "",
            searchQuery: "",
            limit: 10,
            taskType: "memory",
            timeoutMs: 30_000,
          },
          credential: { type: "supermemory.api", data: { apiKey: "sm_k" } },
          signal,
          scope: {},
          sandbox: null,
          tables: null,
          node: { id: "m1", name: "Supermemory Memory" },
        }),
      /needs "namespace"/,
    );
  });

  it("loads profile and optional search results deduplicated", async () => {
    const calls: SupermemoryCall[] = [];
    const run = async (call: SupermemoryCall) => {
      calls.push(call);
      if (call.path.endsWith("/profile")) {
        return {
          profile: {
            static: ["Lives in Tokyo"],
            dynamic: ["Learning Rust"],
          },
        };
      }
      return {
        results: [
          { id: "1", memory: "Learning Rust" },
          { id: "2", memory: "Uses Neovim" },
        ],
      };
    };

    const profileOnly = supermemoryMemory(run, {
      namespace: "u1",
      limit: 5,
      taskType: "memory",
    });
    const m1 = await profileOnly.load();
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.path, "/ns/u1/profile");
    assert.equal(m1.length, 2);
    assert.match(m1[0]?.content ?? "", /Lives in Tokyo/);
    assert.match(m1[0]?.content ?? "", /Learning Rust/);

    const withSearch = supermemoryMemory(run, {
      namespace: "u1",
      searchQuery: "editor",
      limit: 5,
      taskType: "memory",
    });
    const m2 = await withSearch.load();
    assert.equal(calls.length, 3);
    assert.equal(calls[2]?.path, "/ns/u1/search");
    assert.match(m2[0]?.content ?? "", /Uses Neovim/);
    assert.equal((m2[0]?.content.match(/Learning Rust/g) ?? []).length, 1);
  });

  it("returns empty messages when no facts exist", () => {
    assert.deepEqual(formatFactsAsMessages([]), []);
  });

  it("saves non-empty user/assistant transcript and clears listed memories", async () => {
    const calls: SupermemoryCall[] = [];
    const mem = supermemoryMemory(
      async (call) => {
        calls.push(call);
        if (call.path.endsWith("/list/memories")) {
          return { results: [{ id: "mem_1", memory: "Likes tea" }] };
        }
        return { id: "doc_1", status: "accepted" };
      },
      { namespace: "u1", limit: 10, taskType: "memory" },
    );

    const transcript = transcriptOf([
      { role: "user", content: "I drink matcha daily" },
      { role: "assistant", content: "", toolCalls: [{ id: "t1", name: "x", input: {} }] },
      { role: "tool", toolCallId: "t1", name: "x", content: "{}" },
      { role: "assistant", content: "Noted!" },
    ]);
    assert.equal(transcript, "user: I drink matcha daily\nassistant: Noted!");

    await mem.save([
      { role: "user", content: "I drink matcha daily" },
      { role: "tool", toolCallId: "t1", name: "x", content: "{}" },
      { role: "assistant", content: "Noted!" },
    ]);
    assert.equal(calls[0]?.path, "/ns/u1/document");
    assert.equal(calls[0]?.body?.content, transcript);

    const all = await mem.loadAll();
    assert.match(all[0]?.content ?? "", /Likes tea/);

    await mem.clear();
    const del = calls.at(-1);
    assert.equal(del?.method, "DELETE");
    assert.equal(del?.path, "/ns/u1/memories");
    assert.deepEqual(del?.body, { ids: ["mem_1"] });
  });
});
