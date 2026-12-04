// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const SUPABASE_CREDENTIAL = "supabase.apiKey";

export type SupabaseAccess = { projectUrl: string; apiKey: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type SupabaseRequest = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** Table name appended to /rest/v1/. */
  table: string;
  query?: Record<string, string | number | boolean | undefined>;
  /** Raw PostgREST filter string, e.g. "id=eq.1&status=eq.active". */
  filter?: string;
  body?: unknown;
  prefer?: string;
};

/** The project URL and API key from a credential. */
export function supabaseAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): SupabaseAccess {
  if (!credential || credential.type !== SUPABASE_CREDENTIAL) {
    throw new Error("The node needs a Supabase credential");
  }
  const { projectUrl, apiKey } = credential.data;
  if (typeof projectUrl !== "string" || projectUrl.trim() === "") {
    throw new Error('The credential has no "projectUrl"');
  }
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  const base = projectUrl.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) {
    throw new Error('The "projectUrl" must start with http:// or https://');
  }
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw new Error('The "projectUrl" is not a valid URL');
  }
  // A query or hash is dropped. A pasted REST endpoint (`.../rest/v1`) is cut back to the project.
  const path = url.pathname.replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
  return { projectUrl: `${url.origin}${path}`, apiKey: apiKey.trim() };
}

/** An error from Supabase. The message never includes the API key. */
export class SupabaseError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "SupabaseError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Supabase did not accept the API key. Check the project URL and API key",
  403: "Supabase denied this action. The API key may not have permission for this table",
  404: "Supabase did not find the resource. Check the project URL and table name",
  409: "Supabase rejected the request because of a conflict. Check unique constraints or the data",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  for (const key of ["message", "details", "hint", "error_description", "error"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function supabaseErrorOf(label: string, status: number, answer: unknown): SupabaseError {
  const parts = [`Supabase ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new SupabaseError(parts.join(". "), status);
}

/** The full URL, with query values and optional raw filter. */
export function buildUrl(
  projectUrl: string,
  table: string,
  query: SupabaseRequest["query"] = {},
  filter?: string,
): string {
  const path = table ? `/rest/v1/${encodeURIComponent(table)}` : "/rest/v1/";
  const url = new URL(`${projectUrl}${path}`);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  const raw = filter?.trim();
  if (raw) {
    const extra = new URLSearchParams(raw.replace(/^\?/, ""));
    for (const [key, value] of extra.entries()) url.searchParams.append(key, value);
  }
  return url.toString();
}

/** One call. Returns parsed JSON, or `null` when the answer has no body. */
export async function callSupabase(
  access: SupabaseAccess,
  request: SupabaseRequest,
  options: CallOptions,
): Promise<unknown> {
  const hasBody = request.body !== undefined;
  const response = await fetch(
    buildUrl(access.projectUrl, request.table, request.query, request.filter),
    {
      method: request.method,
      headers: {
        apikey: access.apiKey,
        authorization: `Bearer ${access.apiKey}`,
        accept: "application/json",
        ...(hasBody ? { "content-type": "application/json" } : {}),
        ...(request.prefer ? { prefer: request.prefer } : {}),
      },
      ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
      redirect: "error",
      signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
    },
  );

  const text = await response.text();
  let answer: unknown = null;
  if (text !== "") {
    try {
      answer = JSON.parse(text);
    } catch {
      answer = text;
    }
  }

  if (!response.ok) {
    throw supabaseErrorOf(`${request.method} ${request.table}`, response.status, answer);
  }

  return answer;
}
