// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const OPERATIONS = [
  "add",
  "search",
  "getAll",
  "get",
  "update",
  "delete",
  "deleteAll",
  "history",
  "searchAsTool",
  "saveAsTool",
] as const;

export type Operation = (typeof OPERATIONS)[number];

export const OPERATION_LABELS: Record<Operation, string> = {
  add: "Add Memories",
  search: "Search Memories",
  getAll: "Get All Memories",
  get: "Get Memory",
  update: "Update Memory",
  delete: "Delete Memory",
  deleteAll: "Delete All Memories",
  history: "Get Memory History",
  searchAsTool: "Search Memories as Tool",
  saveAsTool: "Save Memory as Tool",
};

const HAS_SCOPE = {
  showWhen: { operation: ["add", "search", "getAll", "deleteAll", "searchAsTool", "saveAsTool"] },
};
const HAS_MEMORY_ID = {
  showWhen: { operation: ["get", "update", "delete", "history"] },
};
const IS_ADD = { showWhen: { operation: ["add"] } };
const IS_TOOL = { showWhen: { operation: ["searchAsTool", "saveAsTool"] } };

export const mem0Config = z.object({
  operation: z
    .enum(OPERATIONS)
    .default("add")
    .meta({
      title: "Operation",
      labels: OPERATION_LABELS,
      hints: {
        add: "Extract and store memories from text or conversation messages",
        search: "Search memories by natural language query",
        getAll: "List stored memories for a user, agent, or run",
        get: "Fetch one memory by its ID",
        update: "Update the text or metadata of one memory",
        delete: "Delete one memory by its ID",
        deleteAll: "Delete all memories for a user, agent, or run",
        history: "Get the edit history of one memory",
        searchAsTool: "Give Mem0 search to an AI Agent on its Tools port",
        saveAsTool: "Let an AI Agent save facts to Mem0 on its Tools port",
      },
    }),
  toolDescription: z
    .string()
    .default("")
    .meta({
      ...IS_TOOL,
      ui: "textarea",
      title: "Tool Description",
      placeholder: "Search or save long-term memories about the user",
      description:
        "Tell the model what this tool does and when to use it. The tool name comes from the node name",
    }),
  userId: z
    .string()
    .default("")
    .meta({
      ...HAS_SCOPE,
      title: "User ID",
      placeholder: "alice",
      description:
        "Identifier of the user. Set at least one of User ID, Agent ID, Run ID, or App ID",
    }),
  agentId: z
    .string()
    .default("")
    .meta({
      ...HAS_SCOPE,
      title: "Agent ID",
      description: "Optional identifier of the agent",
    }),
  runId: z
    .string()
    .default("")
    .meta({
      ...HAS_SCOPE,
      title: "Run ID",
      description: "Optional identifier of the conversation or session",
    }),
  appId: z
    .string()
    .default("")
    .meta({
      ...HAS_SCOPE,
      title: "App ID",
      description: "Optional identifier of the application",
    }),
  inputMode: z
    .enum(["text", "messages"])
    .default("text")
    .meta({
      ...IS_ADD,
      title: "Input Mode",
      labels: { text: "Text", messages: "Messages (JSON)" },
    }),
  text: z
    .string()
    .default("")
    .meta({
      showWhen: [{ operation: ["add"], inputMode: ["text"] }, { operation: ["update"] }],
      ui: "textarea",
      title: "Text",
      description:
        "The text to store as a user message (for Add) or the new memory text (for Update)",
      requiredWhen: { operation: ["add"], inputMode: ["text"] },
    }),
  messages: z
    .string()
    .default("")
    .meta({
      showWhen: { operation: ["add"], inputMode: ["messages"] },
      ui: "code",
      title: "Messages",
      placeholder: '[{"role":"user","content":"I prefer dark mode"}]',
      description: "JSON array of { role, content } message objects",
    }),
  query: z
    .string()
    .default("")
    .meta({
      showWhen: { operation: ["search"] },
      title: "Query",
      description: "Natural language query to search stored memories",
      requiredWhenShown: true,
    }),
  memoryId: z
    .string()
    .default("")
    .meta({
      ...HAS_MEMORY_ID,
      title: "Memory ID",
      description: "The unique ID of the memory",
      requiredWhenShown: true,
    }),
  limit: z
    .number()
    .int()
    .min(1)
    .max(500)
    .default(10)
    .meta({
      showWhen: { operation: ["search", "getAll", "searchAsTool"] },
      title: "Limit",
      description: "Maximum number of memories to return",
    }),
  page: z
    .number()
    .int()
    .min(1)
    .default(1)
    .meta({
      showWhen: { operation: ["getAll"] },
      title: "Page",
      description: "Page number for paginated listing",
    }),
  metadata: z
    .string()
    .default("")
    .meta({
      showWhen: { operation: ["add", "update", "saveAsTool"] },
      ui: "code",
      title: "Metadata (JSON)",
      placeholder: '{"source":"support"}',
      description: "Optional JSON object of metadata to attach to the memory",
    }),
  filters: z
    .string()
    .default("")
    .meta({
      showWhen: { operation: ["search", "getAll", "searchAsTool"] },
      ui: "code",
      title: "Filters (JSON)",
      placeholder: '{"categories":{"in":["preferences"]}}',
      description: "Optional JSON filter object combined with the scope IDs",
    }),
  infer: z
    .boolean()
    .default(true)
    .meta({
      showWhen: { operation: ["add", "saveAsTool"] },
      title: "Infer Facts",
      description: "On: Mem0 extracts structured facts. Off: stores the raw text as-is",
    }),
  customInstructions: z
    .string()
    .default("")
    .meta({
      ...IS_ADD,
      ui: "textarea",
      title: "Custom Instructions",
      description: "Optional Mem0 extraction instructions for this add call",
    }),
  timeoutMs: z.number().int().min(1_000).max(300_000).default(30_000).meta({
    title: "Timeout (ms)",
  }),
});

export type Mem0Config = z.output<typeof mem0Config>;
