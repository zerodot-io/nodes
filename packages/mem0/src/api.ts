// SPDX-License-Identifier: AGPL-3.0-only
import { isRecord, type ResolvedCredential } from "@zerodot/node-sdk";

export const MEM0_CREDENTIAL = "mem0.api";
export const MEM0_API = "https://api.mem0.ai";

export type Mem0Deployment = "cloud" | "selfHosted";

export type Mem0Access = {
  deployment: Mem0Deployment;
  apiKey: string | undefined;
  baseUrl: string;
  orgId: string | undefined;
  projectId: string | undefined;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type Mem0Call = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

export type Mem0Scope = {
  userId?: string;
  agentId?: string;
  runId?: string;
  appId?: string;
};

export type Mem0Message = {
  role: "user" | "assistant";
  content: string;
};

export type Mem0MemoryItem = {
  id?: string;
  memory: string;
  score?: number;
  metadata?: Record<string, unknown>;
  categories?: string[];
  createdAt?: string;
  updatedAt?: string;
  raw: Record<string, unknown>;
};

const optionalText = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
};

/** Normalize and validate the base URL of a Mem0 endpoint. */
export function normalizeBaseUrl(raw: unknown, deployment: Mem0Deployment): string {
  const text = optionalText(raw);
  if (!text) {
    if (deployment === "selfHosted") {
      throw new Error('The self-hosted Mem0 credential needs "baseUrl"');
    }
    return MEM0_API;
  }
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    throw new Error('The Mem0 credential "baseUrl" is not a valid URL');
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error('The Mem0 credential "baseUrl" must use http or https');
  }
  return parsed.toString().replace(/\/+$/, "");
}

/** Extract Mem0 access settings from a resolved credential. */
export function mem0Access(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): Mem0Access {
  if (!credential || credential.type !== MEM0_CREDENTIAL) {
    throw new Error("The node needs a Mem0 credential");
  }
  const deployment: Mem0Deployment =
    credential.data.deployment === "selfHosted" ? "selfHosted" : "cloud";
  const apiKey = optionalText(credential.data.apiKey);
  if (deployment === "cloud" && !apiKey) {
    throw new Error('The credential has no "apiKey"');
  }
  return {
    deployment,
    apiKey,
    baseUrl: normalizeBaseUrl(credential.data.baseUrl, deployment),
    orgId: optionalText(credential.data.orgId),
    projectId: optionalText(credential.data.projectId),
  };
}

/** An error returned by Mem0. `status` is the HTTP status code. */
export class Mem0Error extends Error {
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "Mem0Error";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const HINTS: Record<number, string> = {
  400: "Mem0 rejected the request parameters",
  401: "Mem0 did not accept the API key",
  403: "The API key does not have access to this organization or project",
  404: "Mem0 did not find the memory or endpoint",
  422: "Mem0 did not accept the request fields",
  429: "Mem0 rate limit reached. Try again later",
  500: "Mem0 returned a server error. Try again later",
  502: "Mem0 is temporarily unreachable. Try again later",
  503: "Mem0 is temporarily unavailable. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (!isRecord(answer)) return undefined;
  for (const key of ["detail", "message", "error"]) {
    const value = answer[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
    if (Array.isArray(value)) {
      const text = value
        .map((entry) => {
          if (typeof entry === "string") return entry;
          if (!isRecord(entry) || typeof entry.msg !== "string") return undefined;
          const loc = Array.isArray(entry.loc) ? entry.loc.filter((part) => part !== "body") : [];
          return loc.length > 0 ? `${loc.join(".")}: ${entry.msg}` : entry.msg;
        })
        .filter(Boolean)
        .join("; ");
      if (text !== "") return text;
    }
  }
  return undefined;
}

/** Build a descriptive error for a failed Mem0 HTTP response without leaking secrets. */
export function mem0ErrorOf(
  label: string,
  status: number,
  answer: unknown,
  retryAfter?: number,
): Mem0Error {
  const parts = [`Mem0 ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (retryAfter !== undefined) parts.push(`Try again in ${retryAfter} seconds`);
  return new Mem0Error(parts.join(". "), status, retryAfter);
}

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

function authHeaders(access: Mem0Access): Record<string, string> {
  if (!access.apiKey) return {};
  return access.deployment === "cloud"
    ? { authorization: `Token ${access.apiKey}` }
    : { "x-api-key": access.apiKey };
}

/** Execute one HTTP call against Mem0 Cloud or a self-hosted OSS server. */
export async function callMem0(
  access: Mem0Access,
  call: Mem0Call,
  options: CallOptions,
): Promise<unknown> {
  const url = new URL(`${access.baseUrl}${call.path}`);
  const queryEntries: Record<string, string | number | boolean | undefined> = { ...call.query };
  if (access.deployment === "cloud" && (call.method === "GET" || call.method === "DELETE")) {
    if (access.orgId && queryEntries.org_id === undefined) queryEntries.org_id = access.orgId;
    if (access.projectId && queryEntries.project_id === undefined) {
      queryEntries.project_id = access.projectId;
    }
  }
  for (const [key, value] of Object.entries(queryEntries)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }

  let body: Record<string, unknown> | undefined;
  if (call.body) {
    body = { ...call.body };
    if (access.deployment === "cloud") {
      if (access.orgId && body.org_id === undefined) body.org_id = access.orgId;
      if (access.projectId && body.project_id === undefined) body.project_id = access.projectId;
    }
  }

  const response = await fetch(url, {
    method: call.method,
    headers: {
      accept: "application/json",
      ...authHeaders(access),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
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
    throw mem0ErrorOf(
      `${call.method} ${call.path}`,
      response.status,
      parsed,
      retryAfterOf(response.headers.get("retry-after")),
    );
  }

  return parsed ?? {};
}

/** Extract normalized memory items from a Mem0 list, search, or single response. */
export function extractMemories(answer: unknown): Mem0MemoryItem[] {
  const list = Array.isArray(answer)
    ? answer
    : isRecord(answer) && Array.isArray(answer.results)
      ? answer.results
      : isRecord(answer) && Array.isArray(answer.memories)
        ? answer.memories
        : [];
  const items: Mem0MemoryItem[] = [];
  for (const entry of list) {
    if (!isRecord(entry)) continue;
    const text =
      typeof entry.memory === "string"
        ? entry.memory
        : typeof entry.text === "string"
          ? entry.text
          : typeof entry.data === "string"
            ? entry.data
            : "";
    if (text === "") continue;
    items.push({
      id: typeof entry.id === "string" ? entry.id : undefined,
      memory: text,
      score: typeof entry.score === "number" ? entry.score : undefined,
      metadata: isRecord(entry.metadata) ? entry.metadata : undefined,
      categories: Array.isArray(entry.categories)
        ? entry.categories.filter((c): c is string => typeof c === "string")
        : undefined,
      createdAt: typeof entry.created_at === "string" ? entry.created_at : undefined,
      updatedAt: typeof entry.updated_at === "string" ? entry.updated_at : undefined,
      raw: entry,
    });
  }
  return items;
}
