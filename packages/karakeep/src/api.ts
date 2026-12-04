// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const KARAKEEP_CREDENTIAL = "karakeep.api";

export type KarakeepAccess = { baseUrl: string; apiKey: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type KarakeepRequest = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Path after the API base, for example `/bookmarks`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The base URL and API key from a credential. */
export function karakeepAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): KarakeepAccess {
  if (!credential || credential.type !== KARAKEEP_CREDENTIAL) {
    throw new Error("The node needs a Karakeep credential");
  }
  const { baseUrl, apiKey } = credential.data;
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
    throw new Error('The credential has no "baseUrl"');
  }
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  return {
    baseUrl: baseUrl.trim().replace(/\/+$/, ""),
    apiKey: apiKey.trim(),
  };
}

/** An error from Karakeep. The message never includes the API key. */
export class KarakeepError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "KarakeepError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Karakeep did not accept the API key. Check the key in Karakeep",
  403: "Karakeep denied this action. The API key may lack access to this resource",
  404: "Karakeep could not find the requested resource. Check the IDs",
  409: "Karakeep rejected the request because of a conflict. Check the resource state",
  422: "Karakeep rejected the request. Check the provided fields",
  429: "Karakeep rate-limited the request. Wait and try again",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["message", "error", "detail"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function karakeepErrorOf(label: string, status: number, answer: unknown): KarakeepError {
  const parts = [`Karakeep ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new KarakeepError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  access: KarakeepAccess,
  path: string,
  query: KarakeepRequest["query"] = {},
): string {
  const base = access.baseUrl.endsWith("/") ? access.baseUrl : `${access.baseUrl}/`;
  const relative = path.startsWith("/") ? path.slice(1) : path;
  const url = new URL(relative, base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON value, or `null` when the answer has no body. */
export async function callKarakeep(
  access: KarakeepAccess,
  request: KarakeepRequest,
  options: CallOptions,
): Promise<unknown> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access, request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.apiKey}`,
      accept: "application/json",
      "user-agent": "zerodot",
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const text = await response.text();
  let answer: unknown = null;
  if (text !== "") {
    try {
      answer = JSON.parse(text);
    } catch {
      if (response.ok) {
        throw new KarakeepError(
          `Karakeep ${request.method} ${request.path} returned a response that is not JSON`,
          response.status,
        );
      }
      answer = null;
    }
  }

  if (!response.ok) {
    throw karakeepErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  return answer;
}

export type CursorPage<T> = { items: T[]; nextCursor: string | null };

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

/** Read a cursor-paginated response. */
export function readCursorPage<T>(answer: unknown, listKey: string, label: string): CursorPage<T> {
  const body = asRecord(answer);
  if (!body) throw new Error(`Karakeep ${label} returned an unexpected response`);

  const items = body[listKey];
  if (!Array.isArray(items)) {
    throw new Error(`Karakeep ${label} returned an unexpected response`);
  }

  const next = body.nextCursor;
  if (next !== null && next !== undefined && typeof next !== "string") {
    throw new Error(`Karakeep ${label} returned an unexpected nextCursor`);
  }

  return { items: items as T[], nextCursor: typeof next === "string" ? next : null };
}

/**
 * Read cursor pages until nextCursor is null. Without returnAll, stop at the limit. Each request
 * asks only for the items that are still necessary, so nextCursor skips no item.
 */
export async function collectCursorPages<T>(
  access: KarakeepAccess,
  request: KarakeepRequest,
  listKey: string,
  label: string,
  options: CallOptions & { returnAll: boolean; limit?: number },
): Promise<{ items: T[]; nextCursor: string | null }> {
  const items: T[] = [];
  let cursor = request.query?.cursor;
  const max = options.returnAll ? undefined : options.limit;

  for (;;) {
    const limit = max === undefined ? request.query?.limit : max - items.length;
    const answer = await callKarakeep(
      access,
      { ...request, query: { ...request.query, limit, cursor } },
      options,
    );
    const page = readCursorPage<T>(answer, listKey, label);
    items.push(...page.items);

    if (!page.nextCursor || (max !== undefined && items.length >= max)) {
      return { items, nextCursor: page.nextCursor };
    }

    cursor = page.nextCursor;
  }
}
