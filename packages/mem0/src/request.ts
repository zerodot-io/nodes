// SPDX-License-Identifier: AGPL-3.0-only
import { isRecord } from "@zerodot/node-sdk";
import type { Mem0Call, Mem0Deployment, Mem0Message, Mem0Scope } from "./api";
import type { Mem0Config } from "./config";

const ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

function trimOptional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === "" || trimmed === undefined ? undefined : trimmed;
}

/** Extract non-empty scope identifiers and require at least one when `required` is true. */
export function scopeOf(
  config: Pick<Mem0Scope, "userId" | "agentId" | "runId" | "appId">,
  required = true,
): Record<string, string> {
  const scope: Record<string, string> = {};
  const userId = trimOptional(config.userId);
  const agentId = trimOptional(config.agentId);
  const runId = trimOptional(config.runId);
  const appId = trimOptional(config.appId);
  if (userId) scope.user_id = userId;
  if (agentId) scope.agent_id = agentId;
  if (runId) scope.run_id = runId;
  if (appId) scope.app_id = appId;
  if (required && Object.keys(scope).length === 0) {
    throw new Error('Mem0 needs at least one of "userId", "agentId", "runId", or "appId"');
  }
  return scope;
}

/** Parse an optional JSON object string, throwing a clear field error when invalid. */
export function jsonObjectOf(
  raw: string | undefined,
  field: string,
): Record<string, unknown> | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(`"${field}" must be valid JSON`);
  }
  if (!isRecord(parsed)) {
    throw new Error(`"${field}" must be a JSON object`);
  }
  return parsed;
}

/** Parse messages from JSON text or validate plain text input for Add Memories. */
export function messagesOf(
  config: Pick<Mem0Config, "inputMode" | "text" | "messages">,
): Mem0Message[] {
  if (config.inputMode === "text") {
    const text = config.text.trim();
    if (!text) throw new Error('Mem0 add needs "text"');
    return [{ role: "user", content: text }];
  }
  const raw = config.messages.trim();
  if (!raw) throw new Error('Mem0 add needs "messages"');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('"messages" must be valid JSON');
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('"messages" must be a non-empty JSON array');
  }
  return parsed.map((entry, index) => {
    if (
      !isRecord(entry) ||
      (entry.role !== "user" && entry.role !== "assistant") ||
      typeof entry.content !== "string" ||
      entry.content.trim() === ""
    ) {
      throw new Error(
        `"messages" item ${index + 1} must have "role" (user or assistant) and non-empty "content"`,
      );
    }
    return { role: entry.role, content: entry.content };
  });
}

/** Combine scope fields with optional extra filters into Mem0 v3 filters payload. */
export function mergeFilters(
  scope: Record<string, string>,
  extra: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!extra) return scope;
  if (Object.keys(extra).length === 1 && Array.isArray(extra.AND)) {
    return Object.keys(scope).length > 0 ? { AND: [scope, ...extra.AND] } : extra;
  }
  const hasLogical = "AND" in extra || "OR" in extra || "NOT" in extra;
  if (hasLogical) {
    return Object.keys(scope).length > 0 ? { AND: [scope, extra] } : extra;
  }
  return { ...scope, ...extra };
}

/** Validate a Mem0 memory ID before placing it into a URL path. */
export function memoryIdOf(raw: string | undefined, operation: string): string {
  const id = trimOptional(raw);
  if (!id) throw new Error(`Mem0 ${operation} needs "memoryId"`);
  if (!ID_PATTERN.test(id) || id === "." || id === "..") {
    throw new Error(`Mem0 ${operation}: "memoryId" is not a valid ID`);
  }
  return encodeURIComponent(id);
}

/** Build a Mem0 Add Memories HTTP call. */
export function buildAddCall(
  deployment: Mem0Deployment,
  input: {
    messages: Mem0Message[];
    scope: Record<string, string>;
    metadata?: Record<string, unknown>;
    infer?: boolean;
    customInstructions?: string;
  },
): Mem0Call {
  const body: Record<string, unknown> = {
    messages: input.messages,
    ...input.scope,
    ...(input.metadata ? { metadata: input.metadata } : {}),
    ...(input.infer !== undefined ? { infer: input.infer } : {}),
    ...(input.customInstructions && deployment === "cloud"
      ? { custom_instructions: input.customInstructions }
      : {}),
  };
  return {
    method: "POST",
    path: deployment === "cloud" ? "/v3/memories/add/" : "/memories",
    body,
  };
}

/** Build a Mem0 Search Memories HTTP call. */
export function buildSearchCall(
  deployment: Mem0Deployment,
  input: {
    query: string;
    scope: Record<string, string>;
    limit: number;
    filters?: Record<string, unknown>;
  },
): Mem0Call {
  const query = input.query.trim();
  if (!query) throw new Error('Mem0 search needs "query"');
  if (deployment === "cloud") {
    return {
      method: "POST",
      path: "/v3/memories/search/",
      body: {
        query,
        filters: mergeFilters(input.scope, input.filters),
        top_k: input.limit,
      },
    };
  }
  return {
    method: "POST",
    path: "/search",
    body: {
      query,
      ...input.scope,
      limit: input.limit,
      ...(input.filters ? { filters: input.filters } : {}),
    },
  };
}

/** Build a Mem0 List / Get All Memories HTTP call. */
export function buildGetAllCall(
  deployment: Mem0Deployment,
  input: {
    scope: Record<string, string>;
    limit: number;
    page: number;
    filters?: Record<string, unknown>;
  },
): Mem0Call {
  if (deployment === "cloud") {
    return {
      method: "POST",
      path: "/v3/memories/",
      query: { page: input.page, page_size: input.limit },
      body: { filters: mergeFilters(input.scope, input.filters) },
    };
  }
  return {
    method: "GET",
    path: "/memories",
    query: { ...input.scope, page: input.page, page_size: input.limit },
  };
}

/** Build a Mem0 Delete All Memories HTTP call. */
export function buildDeleteAllCall(
  deployment: Mem0Deployment,
  scope: Record<string, string>,
): Mem0Call {
  return {
    method: "DELETE",
    path: deployment === "cloud" ? "/v1/memories/" : "/memories",
    query: scope,
  };
}

/** Build the HTTP call for any Mem0 step operation without performing network I/O. */
export function buildRequest(deployment: Mem0Deployment, config: Mem0Config): Mem0Call {
  switch (config.operation) {
    case "add":
      return buildAddCall(deployment, {
        messages: messagesOf(config),
        scope: scopeOf(config),
        metadata: jsonObjectOf(config.metadata, "metadata"),
        infer: config.infer,
        customInstructions: trimOptional(config.customInstructions),
      });
    case "search":
      return buildSearchCall(deployment, {
        query: config.query,
        scope: scopeOf(config),
        limit: config.limit,
        filters: jsonObjectOf(config.filters, "filters"),
      });
    case "getAll":
      return buildGetAllCall(deployment, {
        scope: scopeOf(config),
        limit: config.limit,
        page: config.page,
        filters: jsonObjectOf(config.filters, "filters"),
      });
    case "get": {
      const id = memoryIdOf(config.memoryId, "get");
      return {
        method: "GET",
        path: deployment === "cloud" ? `/v1/memories/${id}/` : `/memories/${id}`,
      };
    }
    case "update": {
      const id = memoryIdOf(config.memoryId, "update");
      const text = trimOptional(config.text);
      const metadata = jsonObjectOf(config.metadata, "metadata");
      if (!text && !metadata) {
        throw new Error('Mem0 update needs "text" or "metadata"');
      }
      return {
        method: "PUT",
        path: deployment === "cloud" ? `/v1/memories/${id}/` : `/memories/${id}`,
        body: {
          ...(text ? { text } : {}),
          ...(metadata ? { metadata } : {}),
        },
      };
    }
    case "delete": {
      const id = memoryIdOf(config.memoryId, "delete");
      return {
        method: "DELETE",
        path: deployment === "cloud" ? `/v1/memories/${id}/` : `/memories/${id}`,
      };
    }
    case "deleteAll":
      return buildDeleteAllCall(deployment, scopeOf(config));
    case "history": {
      const id = memoryIdOf(config.memoryId, "history");
      return {
        method: "GET",
        path: deployment === "cloud" ? `/v1/memories/${id}/history/` : `/memories/${id}/history`,
      };
    }
    case "searchAsTool":
    case "saveAsTool":
      throw new Error(`"${config.operation}" is a tool supply mode and cannot run as a step`);
  }
}
