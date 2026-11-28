// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, isRecord, type NodeTool, TOOL_KIND, toolName } from "@zerodot/node-sdk";
import { callMem0, extractMemories, MEM0_CREDENTIAL, type Mem0Access, mem0Access } from "./api";
import { mem0Config, OPERATION_LABELS, OPERATIONS, type Operation } from "./config";
import { MEM0_ICON } from "./icon";
import { buildAddCall, buildRequest, buildSearchCall, jsonObjectOf, scopeOf } from "./request";

const isOperation = (value: unknown): value is Operation =>
  typeof value === "string" && (OPERATIONS as readonly string[]).includes(value);

function memoryTool(
  access: Mem0Access,
  options: {
    name: string;
    mode: "searchAsTool" | "saveAsTool";
    description: string;
    scope: Record<string, string>;
    limit: number;
    filters?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
    infer: boolean;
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
              description: "Natural language query describing what memories to look up",
            },
          },
          required: ["query"],
          additionalProperties: false,
        },
      },
      async call(input, signal) {
        const query = isRecord(input) && typeof input.query === "string" ? input.query.trim() : "";
        if (!query) throw new Error('The tool needs "query"');
        const answer = await callMem0(
          access,
          buildSearchCall(access.deployment, {
            query,
            scope: options.scope,
            limit: options.limit,
            filters: options.filters,
          }),
          {
            signal: signal ?? new AbortController().signal,
            timeoutMs: options.timeoutMs,
          },
        );
        return extractMemories(answer).map(({ raw: _raw, ...item }) => item);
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
            description: "The fact, preference, or information to remember",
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
      const answer = await callMem0(
        access,
        buildAddCall(access.deployment, {
          messages: [{ role: "user", content }],
          scope: options.scope,
          metadata: options.metadata,
          infer: options.infer,
        }),
        {
          signal: signal ?? new AbortController().signal,
          timeoutMs: options.timeoutMs,
        },
      );
      return isRecord(answer) && Object.keys(answer).length > 0 ? answer : { saved: true };
    },
  };
}

export default defineNode({
  type: "mem0.api",
  label: "Mem0",
  description:
    "Add, search, list, update, and delete long-term memories in Mem0, or expose Mem0 as an AI Agent tool",
  category: "integration",
  app: "Mem0",
  actions: [
    { label: "Add memories", config: { operation: "add" } },
    { label: "Search memories", config: { operation: "search" } },
    { label: "Get all memories", config: { operation: "getAll" } },
    { label: "Get a memory", config: { operation: "get" } },
    { label: "Update a memory", config: { operation: "update" } },
    { label: "Delete a memory", config: { operation: "delete" } },
    { label: "Delete all memories", config: { operation: "deleteAll" } },
    { label: "Get memory history", config: { operation: "history" } },
    { label: "Search memories as tool", config: { operation: "searchAsTool" } },
    { label: "Save memory as tool", config: { operation: "saveAsTool" } },
  ],
  icon: "BrainIcon",
  iconUrl: MEM0_ICON,
  config: mem0Config,
  defaultConfig: {
    operation: "add",
    toolDescription: "",
    userId: "",
    agentId: "",
    runId: "",
    appId: "",
    inputMode: "text",
    text: "",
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
  },
  credentialTypes: [MEM0_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  supplyModes: [{ kind: TOOL_KIND, showWhen: { operation: ["searchAsTool", "saveAsTool"] } }],
  subtitle: (config) =>
    isOperation(config.operation) ? OPERATION_LABELS[config.operation] : undefined,
  async run({ config, credential, signal }) {
    const access = mem0Access(credential);
    const call = buildRequest(access.deployment, config);
    const answer = await callMem0(access, call, { signal, timeoutMs: config.timeoutMs });

    if (config.operation === "search" || config.operation === "getAll") {
      return {
        port: "out",
        data: extractMemories(answer).map(({ raw: _raw, ...item }) => item),
      };
    }
    if (config.operation === "delete" || config.operation === "deleteAll") {
      return {
        port: "out",
        data: isRecord(answer) && Object.keys(answer).length > 0 ? answer : { deleted: true },
      };
    }
    return { port: "out", data: answer };
  },
  supply({ config, credential, node }) {
    if (config.operation !== "searchAsTool" && config.operation !== "saveAsTool") {
      throw new Error(`"${config.operation}" is a step operation, not a supply mode`);
    }
    const access = mem0Access(credential);
    const scope = scopeOf(config);
    const defaultDescription =
      config.operation === "searchAsTool"
        ? "Search long-term memories from past conversations about the user"
        : "Save an important fact or preference about the user to long-term memory";
    return memoryTool(access, {
      name: toolName(node.name, new Set()),
      mode: config.operation,
      description: config.toolDescription.trim() || defaultDescription,
      scope,
      limit: config.limit,
      filters: jsonObjectOf(config.filters, "filters"),
      metadata: jsonObjectOf(config.metadata, "metadata"),
      infer: config.infer,
      timeoutMs: config.timeoutMs,
    });
  },
});
