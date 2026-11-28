// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, isRecord, type NodeTool, TOOL_KIND, toolName } from "@zerodot/node-sdk";
import {
  callSupermemory,
  extractResults,
  SUPERMEMORY_CREDENTIAL,
  type SupermemoryAccess,
  supermemoryAccess,
} from "./api";
import { OPERATION_LABELS, OPERATIONS, type Operation, supermemoryConfig } from "./config";
import { SUPERMEMORY_ICON } from "./icon";
import {
  bucketsOf,
  buildAddCall,
  buildProfileCall,
  buildRequest,
  buildSearchCall,
  jsonObjectOf,
  namespaceOf,
} from "./request";

const isOperation = (value: unknown): value is Operation =>
  typeof value === "string" && (OPERATIONS as readonly string[]).includes(value);

function memoryTool(
  access: SupermemoryAccess,
  options: {
    name: string;
    mode: "searchAsTool" | "saveAsTool" | "profileAsTool";
    description: string;
    namespace: string;
    searchMode: "hybrid" | "memories" | "chunks";
    limit: number;
    taskType: "memory" | "superrag";
    buckets?: string[];
    filter?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
    timeoutMs: number;
  },
): NodeTool {
  if (options.mode === "searchAsTool") {
    return {
      spec: {
        name: options.name,
        description: options.description,
        inputSchema: {
          type: "object",
          properties: {
            query: {
              type: "string",
              description: "Natural language query to search stored memories and documents",
            },
          },
          required: ["query"],
          additionalProperties: false,
        },
      },
      async call(input, signal) {
        const query = isRecord(input) && typeof input.query === "string" ? input.query.trim() : "";
        if (!query) throw new Error('The tool needs "query"');
        const answer = await callSupermemory(
          access,
          buildSearchCall(options.namespace, {
            query,
            searchMode: options.searchMode,
            limit: options.limit,
            filter: options.filter,
          }),
          {
            signal: signal ?? new AbortController().signal,
            timeoutMs: options.timeoutMs,
          },
        );
        return extractResults(answer).map(({ raw: _raw, ...item }) => item);
      },
    };
  }

  if (options.mode === "profileAsTool") {
    return {
      spec: {
        name: options.name,
        description: options.description,
        inputSchema: {
          type: "object",
          properties: {
            buckets: {
              type: "string",
              description: "Optional comma-separated profile bucket names to focus on",
            },
          },
          required: [],
          additionalProperties: false,
        },
      },
      async call(input, signal) {
        const buckets =
          isRecord(input) && typeof input.buckets === "string"
            ? bucketsOf(input.buckets)
            : options.buckets;
        return callSupermemory(access, buildProfileCall(options.namespace, { buckets }), {
          signal: signal ?? new AbortController().signal,
          timeoutMs: options.timeoutMs,
        });
      },
    };
  }

  return {
    spec: {
      name: options.name,
      description: options.description,
      inputSchema: {
        type: "object",
        properties: {
          content: {
            type: "string",
            description: "The fact, preference, or knowledge to save into Supermemory",
          },
        },
        required: ["content"],
        additionalProperties: false,
      },
    },
    async call(input, signal) {
      const content =
        isRecord(input) && typeof input.content === "string" ? input.content.trim() : "";
      if (!content) throw new Error('The tool needs "content"');
      return callSupermemory(
        access,
        buildAddCall(options.namespace, {
          content,
          taskType: options.taskType,
          metadata: options.metadata,
        }),
        {
          signal: signal ?? new AbortController().signal,
          timeoutMs: options.timeoutMs,
        },
      );
    },
  };
}

export default defineNode({
  type: "supermemory.api",
  label: "Supermemory",
  description:
    "Add documents, search memories and chunks, fetch user profiles, forget memories, or expose Supermemory as an AI Agent tool",
  category: "integration",
  app: "Supermemory",
  actions: [
    { label: "Add content", config: { operation: "add" } },
    { label: "Search memories and chunks", config: { operation: "search" } },
    { label: "Get user profile", config: { operation: "profile" } },
    { label: "List memories, documents, or chunks", config: { operation: "list" } },
    { label: "Forget memories by ID", config: { operation: "deleteMemories" } },
    { label: "Forget memories by query", config: { operation: "deleteSemantic" } },
    { label: "Search as tool", config: { operation: "searchAsTool" } },
    { label: "Save memory as tool", config: { operation: "saveAsTool" } },
    { label: "Get profile as tool", config: { operation: "profileAsTool" } },
  ],
  icon: "BrainIcon",
  iconUrl: SUPERMEMORY_ICON,
  config: supermemoryConfig,
  defaultConfig: {
    operation: "add",
    toolDescription: "",
    namespace: "",
    content: "",
    customId: "",
    taskType: "memory",
    query: "",
    searchMode: "hybrid",
    listType: "memories",
    buckets: "",
    ids: "",
    dryRun: false,
    limit: 10,
    metadata: "",
    filter: "",
    timeoutMs: 30_000,
  },
  credentialTypes: [SUPERMEMORY_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  supplyModes: [
    {
      kind: TOOL_KIND,
      showWhen: { operation: ["searchAsTool", "saveAsTool", "profileAsTool"] },
    },
  ],
  subtitle: (config) =>
    isOperation(config.operation) ? OPERATION_LABELS[config.operation] : undefined,
  async run({ config, credential, signal }) {
    const access = supermemoryAccess(credential);
    const call = buildRequest(config, access.defaultNamespace);
    const answer = await callSupermemory(access, call, { signal, timeoutMs: config.timeoutMs });

    if (config.operation === "search" || config.operation === "list") {
      return {
        port: "out",
        data: extractResults(answer).map(({ raw: _raw, ...item }) => item),
      };
    }
    if (config.operation === "deleteMemories" || config.operation === "deleteSemantic") {
      return {
        port: "out",
        data: isRecord(answer) && Object.keys(answer).length > 0 ? answer : { deleted: true },
      };
    }
    return { port: "out", data: answer };
  },
  supply({ config, credential, node }) {
    if (
      config.operation !== "searchAsTool" &&
      config.operation !== "saveAsTool" &&
      config.operation !== "profileAsTool"
    ) {
      throw new Error(`"${config.operation}" is a step operation, not a supply mode`);
    }
    const access = supermemoryAccess(credential);
    const namespace = namespaceOf(config.namespace, access.defaultNamespace);
    const defaultDescription =
      config.operation === "searchAsTool"
        ? "Search memories and documents stored in Supermemory"
        : config.operation === "profileAsTool"
          ? "Fetch the user's static and dynamic memory profile from Supermemory"
          : "Save an important fact, note, or preference into Supermemory";

    return memoryTool(access, {
      name: toolName(node.name, new Set()),
      mode: config.operation,
      description: config.toolDescription.trim() || defaultDescription,
      namespace,
      searchMode: config.searchMode,
      limit: config.limit,
      taskType: config.taskType,
      buckets: bucketsOf(config.buckets),
      filter: jsonObjectOf(config.filter, "filter"),
      metadata: jsonObjectOf(config.metadata, "metadata"),
      timeoutMs: config.timeoutMs,
    });
  },
});
