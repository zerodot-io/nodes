// SPDX-License-Identifier: AGPL-3.0-only
import { isRecord, type ResolvedCredential } from "@zerodot/node-sdk";

export const SUPERMEMORY_CREDENTIAL = "supermemory.api";
export const SUPERMEMORY_API = "https://api.supermemory.ai";

export type SupermemoryAccess = {
  apiKey: string;
  baseUrl: string;
  defaultNamespace: string | undefined;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type SupermemoryCall = {
  method: "GET" | "POST" | "DELETE";
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

export type SupermemoryResultItem = {
  id?: string;
  content: string;
  similarity?: number;
  metadata?: Record<string, unknown>;
  isLatest?: boolean;
  isInference?: boolean;
  raw: Record<string, unknown>;
};

const optionalText = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
};

/** Normalize and validate the Supermemory API base URL. */
export function normalizeBaseUrl(raw: unknown): string {
  const text = optionalText(raw);
  if (!text) return SUPERMEMORY_API;
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    throw new Error('The Supermemory credential "baseUrl" is not a valid URL');
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error('The Supermemory credential "baseUrl" must use http or https');
  }
  return parsed.toString().replace(/\/+$/, "");
}

/** Extract Supermemory access settings from a resolved credential. */
export function supermemoryAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): SupermemoryAccess {
  if (!credential || credential.type !== SUPERMEMORY_CREDENTIAL) {
    throw new Error("The node needs a Supermemory credential");
  }
  const apiKey = optionalText(credential.data.apiKey);
  if (!apiKey) {
    throw new Error('The credential has no "apiKey"');
  }
  return {
    apiKey,
    baseUrl: normalizeBaseUrl(credential.data.baseUrl),
    defaultNamespace: optionalText(credential.data.defaultNamespace),
  };
}

/** An error returned by Supermemory. `status` is the HTTP status code. */
export class SupermemoryError extends Error {
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "SupermemoryError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const HINTS: Record<number, string> = {
  400: "Supermemory rejected the request parameters",
  401: "Supermemory did not accept the API key",
  403: "The API key does not have access to this resource",
  404: "Supermemory did not find the document or endpoint",
  422: "Supermemory did not accept the request fields",
  429: "Supermemory rate limit reached. Try again later",
  500: "Supermemory returned a server error. Try again later",
  502: "Supermemory is temporarily unreachable. Try again later",
  503: "Supermemory is temporarily unavailable. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (!isRecord(answer)) return undefined;
  for (const key of ["error", "message", "detail"]) {
    const value = answer[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
    if (isRecord(value) && typeof value.message === "string" && value.message.trim() !== "") {
      return value.message.trim();
    }
  }
  return undefined;
}

/** Build a descriptive error for a failed Supermemory HTTP response without leaking secrets. */
export function supermemoryErrorOf(
  label: string,
  status: number,
  answer: unknown,
  retryAfter?: number,
): SupermemoryError {
  const parts = [`Supermemory ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (retryAfter !== undefined) parts.push(`Try again in ${retryAfter} seconds`);
  return new SupermemoryError(parts.join(". "), status, retryAfter);
}

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

/** Execute one HTTP call against the Supermemory REST API. */
export async function callSupermemory(
  access: SupermemoryAccess,
  call: SupermemoryCall,
  options: CallOptions,
): Promise<unknown> {
  const url = new URL(`${access.baseUrl}${call.path}`);
  if (call.query) {
    for (const [key, value] of Object.entries(call.query)) {
      if (value === undefined || value === "") continue;
      url.searchParams.set(key, String(value));
    }
  }

  const response = await fetch(url, {
    method: call.method,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${access.apiKey}`,
      ...(call.body ? { "content-type": "application/json" } : {}),
    },
    body: call.body ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const text = await response.text();
  let parsed: unknown = {};
  if (text !== "") {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    throw supermemoryErrorOf(
      `${call.method} ${call.path}`,
      response.status,
      parsed,
      retryAfterOf(response.headers.get("retry-after")),
    );
  }

  return parsed ?? {};
}

function contentTextOf(entry: Record<string, unknown>): string {
  for (const key of ["memory", "content", "chunk", "text", "title"]) {
    const value = entry[key];
    if (typeof value === "string" && value.trim() !== "") return value;
  }
  return "";
}

/** Extract normalized items from Supermemory search or list responses. */
export function extractResults(answer: unknown): SupermemoryResultItem[] {
  const list = Array.isArray(answer)
    ? answer
    : isRecord(answer)
      ? Array.isArray(answer.results)
        ? answer.results
        : Array.isArray(answer.memories)
          ? answer.memories
          : Array.isArray(answer.documents)
            ? answer.documents
            : Array.isArray(answer.chunks)
              ? answer.chunks
              : Array.isArray(answer.items)
                ? answer.items
                : []
      : [];

  const items: SupermemoryResultItem[] = [];
  for (const entry of list) {
    if (!isRecord(entry)) continue;
    const content = contentTextOf(entry);
    if (content === "" && typeof entry.id !== "string") continue;
    items.push({
      id: typeof entry.id === "string" ? entry.id : undefined,
      content,
      similarity:
        typeof entry.similarity === "number"
          ? entry.similarity
          : typeof entry.score === "number"
            ? entry.score
            : undefined,
      metadata: isRecord(entry.metadata) ? entry.metadata : undefined,
      isLatest: typeof entry.isLatest === "boolean" ? entry.isLatest : undefined,
      isInference: typeof entry.isInference === "boolean" ? entry.isInference : undefined,
      raw: entry,
    });
  }
  return items;
}

/** Extract static, dynamic, and bucketed profile facts from `/ns/{namespace}/profile`. */
export function extractProfileFacts(answer: unknown): {
  staticFacts: string[];
  dynamicFacts: string[];
  bucketFacts: Record<string, string[]>;
  allFacts: string[];
} {
  const container =
    isRecord(answer) && isRecord(answer.profile) ? answer.profile : isRecord(answer) ? answer : {};
  const toStrings = (value: unknown) =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string" && item.trim() !== "")
      : [];

  const staticFacts = toStrings(container.static);
  const dynamicFacts = toStrings(container.dynamic);
  const bucketFacts: Record<string, string[]> = {};
  if (isRecord(container.buckets)) {
    for (const [name, list] of Object.entries(container.buckets)) {
      const items = toStrings(list);
      if (items.length > 0) bucketFacts[name] = items;
    }
  }

  const seen = new Set<string>();
  const allFacts: string[] = [];
  for (const fact of [...staticFacts, ...dynamicFacts, ...Object.values(bucketFacts).flat()]) {
    if (seen.has(fact)) continue;
    seen.add(fact);
    allFacts.push(fact);
  }
  return { staticFacts, dynamicFacts, bucketFacts, allFacts };
}
