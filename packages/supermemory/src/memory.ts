// SPDX-License-Identifier: AGPL-3.0-only
import { defineSupplyNode } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  callSupermemory,
  extractProfileFacts,
  extractResults,
  SUPERMEMORY_CREDENTIAL,
  type SupermemoryCall,
  supermemoryAccess,
} from "./api";
import { TASK_TYPES } from "./config";
import { SUPERMEMORY_ICON } from "./icon";
import {
  buildAddCall,
  buildListCall,
  buildProfileCall,
  buildSearchCall,
  namespaceOf,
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

export type SupermemoryRunner = (call: SupermemoryCall) => Promise<unknown>;

export type SupermemoryMemoryOptions = {
  namespace: string;
  searchQuery?: string;
  limit: number;
  taskType: "memory" | "superrag";
};

/** Format unique memory lines as an alternating user/assistant context pair for the agent. */
export function formatFactsAsMessages(facts: string[]): AgentMessage[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const fact of facts) {
    const trimmed = fact.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(`- ${trimmed}`);
  }
  if (unique.length === 0) return [];
  return [
    {
      role: "user",
      content: `Relevant memories from previous interactions:\n${unique.join("\n")}`,
    },
    {
      role: "assistant",
      content: "I will keep these memories in mind.",
    },
  ];
}

/** Format user/assistant turn messages into a clean transcript for Supermemory ingestion. */
export function transcriptOf(messages: AgentMessage[]): string {
  const lines: string[] = [];
  for (const message of messages) {
    if (message.role !== "user" && message.role !== "assistant") continue;
    const content = message.content.trim();
    if (!content) continue;
    lines.push(`${message.role}: ${content}`);
  }
  return lines.join("\n");
}

/** Build an `ai.memory` implementation backed by Supermemory. */
export function supermemoryMemory(
  run: SupermemoryRunner,
  options: SupermemoryMemoryOptions,
): Memory {
  const listMemories = async () => {
    const answer = await run(
      buildListCall(options.namespace, {
        listType: "memories",
        limit: options.limit,
      }),
    );
    return extractResults(answer);
  };

  return {
    async load() {
      const query = options.searchQuery?.trim();
      const profilePromise = run(buildProfileCall(options.namespace, {}));
      const searchPromise = query
        ? run(
            buildSearchCall(options.namespace, {
              query,
              searchMode: "memories",
              limit: options.limit,
            }),
          )
        : undefined;

      const [profileAnswer, searchAnswer] = await Promise.all([profilePromise, searchPromise]);
      const { allFacts } = extractProfileFacts(profileAnswer);
      const searchFacts = searchAnswer
        ? extractResults(searchAnswer).map((item) => item.content)
        : [];
      return formatFactsAsMessages([...allFacts, ...searchFacts]);
    },
    async save(messages) {
      const transcript = transcriptOf(messages);
      if (!transcript) return;
      await run(
        buildAddCall(options.namespace, {
          content: transcript,
          taskType: options.taskType,
        }),
      );
    },
    async loadAll() {
      const items = await listMemories();
      return formatFactsAsMessages(items.map((item) => item.content));
    },
    async clear() {
      const items = await listMemories();
      const ids = items.map((item) => item.id).filter((id): id is string => Boolean(id));
      if (ids.length === 0) return;
      await run({
        method: "DELETE",
        path: `/ns/${options.namespace}/memories`,
        body: { ids },
      });
    },
  };
}

export default defineSupplyNode({
  type: "supermemory.memory",
  label: "Supermemory Memory",
  description: "Keeps long-term memories and user profiles of the AI Agent in Supermemory",
  category: "integration",
  app: "Supermemory",
  icon: "BrainIcon",
  iconUrl: SUPERMEMORY_ICON,
  supplies: MEMORY_KIND,
  config: z.object({
    namespace: z.string().default("").meta({
      title: "Namespace",
      placeholder: "{{ $input.userId }}",
      description:
        "Namespace isolating the user or session. Uses the credential Default Namespace when empty",
    }),
    searchQuery: z.string().default("").meta({
      title: "Search Query",
      placeholder: "{{ $input.prompt }}",
      description:
        "Optional. When set, loads relevant memories alongside the user profile; when empty, loads the user profile",
    }),
    limit: z.number().int().min(1).max(100).default(10).meta({
      title: "Limit",
      description: "Maximum number of search or listed memories to load",
    }),
    taskType: z
      .enum(TASK_TYPES)
      .default("memory")
      .meta({
        title: "Task Type",
        labels: { memory: "Memory (extract facts & profile)", superrag: "SuperRAG (chunks only)" },
      }),
    timeoutMs: z.number().int().min(1_000).max(300_000).default(30_000).meta({
      title: "Timeout (ms)",
    }),
  }),
  defaultConfig: {
    namespace: "",
    searchQuery: "",
    limit: 10,
    taskType: "memory",
    timeoutMs: 30_000,
  },
  credentialTypes: [SUPERMEMORY_CREDENTIAL],
  subtitle: (config) =>
    typeof config.namespace === "string" && config.namespace.trim() !== ""
      ? config.namespace.trim()
      : undefined,
  supply({ config, credential, signal }) {
    const access = supermemoryAccess(credential);
    const namespace = namespaceOf(config.namespace, access.defaultNamespace);
    return supermemoryMemory(
      (call) => callSupermemory(access, call, { signal, timeoutMs: config.timeoutMs }),
      {
        namespace,
        searchQuery: config.searchQuery,
        limit: config.limit,
        taskType: config.taskType,
      },
    );
  },
});
