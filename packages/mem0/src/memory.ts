// SPDX-License-Identifier: AGPL-3.0-only
import { defineSupplyNode } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  callMem0,
  extractMemories,
  MEM0_CREDENTIAL,
  type Mem0Call,
  type Mem0Deployment,
  type Mem0MemoryItem,
  type Mem0Message,
  mem0Access,
} from "./api";
import { MEM0_ICON } from "./icon";
import {
  buildAddCall,
  buildDeleteAllCall,
  buildGetAllCall,
  buildSearchCall,
  scopeOf,
} from "./request";

/** The supply kind of the Memory port of the AI Agent. */
export const MEMORY_KIND = "ai.memory";

/** Message shape expected by `@zerodot/ai-agent`. */
export type AgentMessage =
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string;
      toolCalls?: { id: string; name: string; input: unknown }[];
      raw?: { provider: string; content: unknown };
    }
  | { role: "tool"; toolCallId: string; name: string; content: string; isError?: boolean };

/** The value of an `"ai.memory"` supply. */
export type Memory = {
  load(): Promise<AgentMessage[]>;
  save(messages: AgentMessage[]): Promise<void>;
  loadAll(): Promise<AgentMessage[]>;
  clear(): Promise<void>;
};

export type Mem0Runner = (call: Mem0Call) => Promise<unknown>;

export type Mem0MemoryOptions = {
  deployment: Mem0Deployment;
  scope: Record<string, string>;
  searchQuery?: string;
  limit: number;
  infer: boolean;
};

/** Format retrieved Mem0 facts as an alternating user/assistant context pair for the agent. */
export function formatMemoriesAsMessages(items: Mem0MemoryItem[]): AgentMessage[] {
  const lines = items.map((item) => `- ${item.memory}`);
  if (lines.length === 0) return [];
  return [
    {
      role: "user",
      content: `Relevant memories from previous interactions:\n${lines.join("\n")}`,
    },
    {
      role: "assistant",
      content: "I will keep these memories in mind.",
    },
  ];
}

/** Extract user/assistant messages with non-empty text for Mem0 ingestion. */
export function toMem0Messages(messages: AgentMessage[]): Mem0Message[] {
  const out: Mem0Message[] = [];
  for (const message of messages) {
    if (message.role !== "user" && message.role !== "assistant") continue;
    const content = message.content.trim();
    if (content === "") continue;
    out.push({ role: message.role, content });
  }
  return out;
}

/** Build an `ai.memory` implementation backed by Mem0. */
export function mem0Memory(run: Mem0Runner, options: Mem0MemoryOptions): Memory {
  const listAll = async () => {
    const answer = await run(
      buildGetAllCall(options.deployment, {
        scope: options.scope,
        limit: options.limit,
        page: 1,
      }),
    );
    return formatMemoriesAsMessages(extractMemories(answer));
  };

  return {
    async load() {
      const query = options.searchQuery?.trim();
      if (query) {
        const answer = await run(
          buildSearchCall(options.deployment, {
            query,
            scope: options.scope,
            limit: options.limit,
          }),
        );
        return formatMemoriesAsMessages(extractMemories(answer));
      }
      return listAll();
    },
    async save(messages) {
      const prepared = toMem0Messages(messages);
      if (prepared.length === 0) return;
      await run(
        buildAddCall(options.deployment, {
          messages: prepared,
          scope: options.scope,
          infer: options.infer,
        }),
      );
    },
    loadAll: listAll,
    async clear() {
      await run(buildDeleteAllCall(options.deployment, options.scope));
    },
  };
}

export default defineSupplyNode({
  type: "mem0.memory",
  label: "Mem0 Memory",
  description: "Keeps long-term memories of the AI Agent in Mem0",
  category: "integration",
  app: "Mem0",
  icon: "BrainIcon",
  iconUrl: MEM0_ICON,
  supplies: MEMORY_KIND,
  config: z.object({
    userId: z.string().default("").meta({
      title: "User ID",
      placeholder: "{{ $input.userId }}",
      description:
        "Identifier of the user. Set at least one of User ID, Agent ID, Run ID, or App ID",
    }),
    agentId: z.string().default("").meta({
      title: "Agent ID",
      description: "Optional identifier of the agent",
    }),
    runId: z.string().default("").meta({
      title: "Run ID",
      description: "Optional identifier of the conversation or session",
    }),
    appId: z.string().default("").meta({
      title: "App ID",
      description: "Optional identifier of the application",
    }),
    searchQuery: z.string().default("").meta({
      title: "Search Query",
      placeholder: "{{ $input.prompt }}",
      description:
        "Optional. When set, loads only memories relevant to this query; when empty, loads recent memories",
    }),
    limit: z.number().int().min(1).max(100).default(10).meta({
      title: "Limit",
      description: "Maximum number of memories to load into the agent context",
    }),
    infer: z.boolean().default(true).meta({
      title: "Infer Facts",
      description: "On: Mem0 extracts structured facts. Off: stores messages as-is",
    }),
    timeoutMs: z.number().int().min(1_000).max(300_000).default(30_000).meta({
      title: "Timeout (ms)",
    }),
  }),
  defaultConfig: {
    userId: "",
    agentId: "",
    runId: "",
    appId: "",
    searchQuery: "",
    limit: 10,
    infer: true,
    timeoutMs: 30_000,
  },
  credentialTypes: [MEM0_CREDENTIAL],
  subtitle: (config) => {
    for (const key of ["userId", "agentId", "runId", "appId"] as const) {
      const value = config[key];
      if (typeof value === "string" && value.trim() !== "") return value.trim();
    }
    return undefined;
  },
  supply({ config, credential, signal }) {
    const access = mem0Access(credential);
    const scope = scopeOf(config);
    return mem0Memory((call) => callMem0(access, call, { signal, timeoutMs: config.timeoutMs }), {
      deployment: access.deployment,
      scope,
      searchQuery: config.searchQuery,
      limit: config.limit,
      infer: config.infer,
    });
  },
});
