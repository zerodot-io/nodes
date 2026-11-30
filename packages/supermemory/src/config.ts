// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const OPERATIONS = [
  "add",
  "search",
  "profile",
  "list",
  "deleteMemories",
  "deleteSemantic",
  "searchAsTool",
  "saveAsTool",
  "profileAsTool",
] as const;

export type Operation = (typeof OPERATIONS)[number];

export const OPERATION_LABELS: Record<Operation, string> = {
  add: "Add Content",
  search: "Search",
  profile: "Get Profile",
  list: "List Resources",
  deleteMemories: "Forget Memories by ID",
  deleteSemantic: "Forget Memories by Query",
  searchAsTool: "Search as Tool",
  saveAsTool: "Save Memory as Tool",
  profileAsTool: "Get Profile as Tool",
};

export const TASK_TYPES = ["memory", "superrag"] as const;
export const SEARCH_MODES = ["hybrid", "memories", "chunks"] as const;
export const LIST_TYPES = ["memories", "documents", "chunks"] as const;

const IS_TOOL = { showWhen: { operation: ["searchAsTool", "saveAsTool", "profileAsTool"] } };

export const supermemoryConfig = z.object({
  operation: z
    .enum(OPERATIONS)
    .default("add")
    .meta({
      title: "Operation",
      labels: OPERATION_LABELS,
      hints: {
        add: "Ingest text, conversation, URL, or document into a namespace",
        search: "Search memories, chunks, or hybrid results",
        profile: "Get static and dynamic profile context for a namespace",
        list: "List stored memories, documents, or chunks",
        deleteMemories: "Soft-delete specific memories by their IDs",
        deleteSemantic: "Soft-delete memories matching a natural language query",
        searchAsTool: "Give Supermemory search to an AI Agent on its Tools port",
        saveAsTool: "Let an AI Agent save memories to Supermemory on its Tools port",
        profileAsTool: "Let an AI Agent fetch user profiles on its Tools port",
      },
    }),
  toolDescription: z
    .string()
    .default("")
    .meta({
      ...IS_TOOL,
      ui: "textarea",
      title: "Tool Description",
      placeholder: "Search long-term memories and knowledge in Supermemory",
      description:
        "Tell the model what this tool does and when to use it. The tool name comes from the node name",
    }),
  namespace: z.string().default("").meta({
    title: "Namespace",
    placeholder: "user_123",
    description:
      "Namespace isolating the data (e.g. user ID). Uses the credential Default Namespace when empty",
  }),
  content: z
    .string()
    .default("")
    .meta({
      showWhen: { operation: ["add"] },
      ui: "textarea",
      title: "Content",
      description: "Text, conversation transcript, or URL to ingest",
      requiredWhenShown: true,
    }),
  customId: z
    .string()
    .default("")
    .meta({
      showWhen: { operation: ["add"] },
      title: "Custom ID",
      description: "Optional external ID to associate with this document",
    }),
  taskType: z
    .enum(TASK_TYPES)
    .default("memory")
    .meta({
      showWhen: { operation: ["add", "saveAsTool"] },
      title: "Task Type",
      labels: { memory: "Memory (extract facts & profile)", superrag: "SuperRAG (chunks only)" },
    }),
  query: z
    .string()
    .default("")
    .meta({
      showWhen: { operation: ["search", "deleteSemantic"] },
      title: "Query",
      description: "Natural language query to search or match memories to forget",
      requiredWhenShown: true,
    }),
  searchMode: z
    .enum(SEARCH_MODES)
    .default("hybrid")
    .meta({
      showWhen: { operation: ["search", "searchAsTool"] },
      title: "Search Mode",
      labels: {
        hybrid: "Hybrid (memories + chunks)",
        memories: "Memories only",
        chunks: "Chunks only",
      },
    }),
  listType: z
    .enum(LIST_TYPES)
    .default("memories")
    .meta({
      showWhen: { operation: ["list"] },
      title: "Resource Type",
      labels: { memories: "Memories", documents: "Documents", chunks: "Chunks" },
    }),
  buckets: z
    .string()
    .default("")
    .meta({
      showWhen: { operation: ["profile", "profileAsTool"] },
      title: "Buckets",
      placeholder: "preferences, goals",
      description: "Optional comma-separated profile bucket names to filter by",
    }),
  ids: z
    .string()
    .default("")
    .meta({
      showWhen: { operation: ["deleteMemories"] },
      title: "Memory IDs",
      placeholder: "mem_1, mem_2",
      description: "Comma-separated IDs or JSON array of memory IDs to soft-delete",
      requiredWhenShown: true,
    }),
  dryRun: z
    .boolean()
    .default(false)
    .meta({
      showWhen: { operation: ["deleteSemantic"] },
      title: "Dry Run",
      description: "On: previews matching memories without deleting them",
    }),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(10)
    .meta({
      showWhen: { operation: ["search", "list", "searchAsTool"] },
      title: "Limit",
      description: "Maximum number of results to return",
    }),
  metadata: z
    .string()
    .default("")
    .meta({
      showWhen: { operation: ["add", "saveAsTool"] },
      ui: "code",
      title: "Metadata (JSON)",
      placeholder: '{"source":"chat"}',
      description: "Optional JSON object of metadata attached to the ingested content",
    }),
  filter: z
    .string()
    .default("")
    .meta({
      showWhen: { operation: ["search", "list", "searchAsTool"] },
      ui: "code",
      title: "Filter (JSON)",
      placeholder: '{"field":"type","operator":"eq","value":"conversation"}',
      description: "Optional JSON filter object passed to Supermemory",
    }),
  timeoutMs: z.number().int().min(1_000).max(300_000).default(30_000).meta({
    title: "Timeout (ms)",
  }),
});

export type SupermemoryConfig = z.output<typeof supermemoryConfig>;
