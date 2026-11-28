// SPDX-License-Identifier: AGPL-3.0-only
import { isRecord } from "@zerodot/node-sdk";
import type { SupermemoryCall } from "./api";
import type { SupermemoryConfig } from "./config";

function trimOptional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === "" || trimmed === undefined ? undefined : trimmed;
}

/** Validate and URL-encode the Supermemory namespace, falling back to credential default. */
export function namespaceOf(raw: string | undefined, fallback?: string): string {
  const ns = trimOptional(raw) ?? trimOptional(fallback);
  if (!ns) {
    throw new Error('Supermemory needs "namespace"');
  }
  if (ns === "." || ns === ".." || /[\r\n]/.test(ns)) {
    throw new Error('Supermemory: "namespace" is not valid');
  }
  return encodeURIComponent(ns);
}

/** Parse an optional JSON object string, throwing a field-scoped error on invalid input. */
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

/** Parse a comma-separated string or JSON array into a non-empty list of IDs. */
export function idsOf(raw: string | undefined): string[] {
  const trimmed = raw?.trim();
  if (!trimmed) throw new Error('Supermemory deleteMemories needs "ids"');
  if (trimmed.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('"ids" must be valid JSON or comma-separated IDs');
    }
    if (!Array.isArray(parsed)) {
      throw new Error('"ids" JSON must be an array of strings');
    }
    const list = parsed
      .filter((entry): entry is string => typeof entry === "string")
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (list.length === 0) throw new Error("Supermemory deleteMemories needs at least one ID");
    return list;
  }
  const list = trimmed
    .split(/[\s,]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (list.length === 0) throw new Error("Supermemory deleteMemories needs at least one ID");
  return list;
}

/** Parse optional comma-separated or JSON array bucket names. */
export function bucketsOf(raw: string | undefined): string[] | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('"buckets" must be valid JSON or comma-separated names');
    }
    if (!Array.isArray(parsed)) throw new Error('"buckets" JSON must be an array');
    const list = parsed
      .filter((entry): entry is string => typeof entry === "string")
      .map((entry) => entry.trim())
      .filter(Boolean);
    return list.length > 0 ? list : undefined;
  }
  const list = trimmed
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return list.length > 0 ? list : undefined;
}

export function buildAddCall(
  namespace: string,
  input: {
    content: string;
    customId?: string;
    taskType: "memory" | "superrag";
    metadata?: Record<string, unknown>;
  },
): SupermemoryCall {
  const content = input.content.trim();
  if (!content) throw new Error('Supermemory add needs "content"');
  return {
    method: "POST",
    path: `/ns/${namespace}/document`,
    body: {
      content,
      taskType: input.taskType,
      ...(input.customId ? { customId: input.customId } : {}),
      ...(input.metadata ? { metadata: input.metadata } : {}),
    },
  };
}

export function buildSearchCall(
  namespace: string,
  input: {
    query: string;
    searchMode: "hybrid" | "memories" | "chunks";
    limit: number;
    filter?: Record<string, unknown>;
  },
): SupermemoryCall {
  const query = input.query.trim();
  if (!query) throw new Error('Supermemory search needs "query"');
  return {
    method: "POST",
    path: `/ns/${namespace}/search`,
    body: {
      query,
      searchMode: input.searchMode,
      limit: input.limit,
      ...(input.filter ? { filter: input.filter } : {}),
    },
  };
}

export function buildProfileCall(
  namespace: string,
  input: { buckets?: string[] },
): SupermemoryCall {
  return {
    method: "POST",
    path: `/ns/${namespace}/profile`,
    body: {
      ...(input.buckets ? { buckets: input.buckets } : {}),
    },
  };
}

export function buildListCall(
  namespace: string,
  input: {
    listType: "memories" | "documents" | "chunks";
    limit: number;
    filter?: Record<string, unknown>;
  },
): SupermemoryCall {
  return {
    method: "POST",
    path: `/ns/${namespace}/list/${input.listType}`,
    query: { limit: input.limit },
    body: {
      ...(input.filter ? { filter: input.filter } : {}),
    },
  };
}

/** Build the HTTP call for any Supermemory step operation without performing network I/O. */
export function buildRequest(
  config: SupermemoryConfig,
  defaultNamespace?: string,
): SupermemoryCall {
  const ns = namespaceOf(config.namespace, defaultNamespace);
  switch (config.operation) {
    case "add":
      return buildAddCall(ns, {
        content: config.content,
        customId: trimOptional(config.customId),
        taskType: config.taskType,
        metadata: jsonObjectOf(config.metadata, "metadata"),
      });
    case "search":
      return buildSearchCall(ns, {
        query: config.query,
        searchMode: config.searchMode,
        limit: config.limit,
        filter: jsonObjectOf(config.filter, "filter"),
      });
    case "profile":
      return buildProfileCall(ns, { buckets: bucketsOf(config.buckets) });
    case "list":
      return buildListCall(ns, {
        listType: config.listType,
        limit: config.limit,
        filter: jsonObjectOf(config.filter, "filter"),
      });
    case "deleteMemories":
      return {
        method: "DELETE",
        path: `/ns/${ns}/memories`,
        body: { ids: idsOf(config.ids) },
      };
    case "deleteSemantic": {
      const query = config.query.trim();
      if (!query) throw new Error('Supermemory deleteSemantic needs "query"');
      return {
        method: "DELETE",
        path: `/ns/${ns}/memories/semantic`,
        body: {
          query,
          dryRun: config.dryRun,
        },
      };
    }
    case "searchAsTool":
    case "saveAsTool":
    case "profileAsTool":
      throw new Error(`"${config.operation}" is a tool supply mode and cannot run as a step`);
  }
}
