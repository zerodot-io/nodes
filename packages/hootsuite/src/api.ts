// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const HOOTSUITE_CREDENTIAL = "hootsuite.oauth2";
export const HOOTSUITE_HOST = "https://platform.hootsuite.com";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** The most that Hootsuite sends in one page of messages. */
const PAGE_SIZE = 100;

export type HootsuiteAccess = { authorization: string };

/** The `Authorization` value of a Hootsuite credential. It is a Bearer token. */
export function hootsuiteAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): HootsuiteAccess {
  if (!credential || credential.type !== HOOTSUITE_CREDENTIAL) {
    throw new Error("The node needs a Hootsuite credential");
  }
  const { accessToken } = credential.data;
  if (typeof accessToken !== "string" || accessToken === "") {
    throw new Error("The Hootsuite credential is not connected to an account yet");
  }
  return { authorization: `Bearer ${accessToken}` };
}

export type QueryValue = string | number | boolean | undefined;

export type HootsuiteRequest = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** The path after the host, for example `/v1/messages`. */
  path: string;
  query?: Record<string, QueryValue>;
  body?: Record<string, unknown>;
  /**
   * How a list works. `cursor`: the `metadata.cursor.next` of Hootsuite, with `limit` as page
   * size. `scim`: `startIndex` and `count`. A SCIM call returns a `Resources` list.
   */
  list?: "cursor" | "scim";
};

type CallOptions = { signal: AbortSignal; timeoutMs: number };

type ApiError = { code?: number; message?: string; id?: string };

type Envelope = {
  data?: unknown;
  errors?: ApiError[];
  metadata?: { cursor?: { next?: string | null } };
};

/** The full URL of a request, with the query. A value that is empty is not sent. */
export function buildUrl(path: string, query: Record<string, QueryValue> = {}): string {
  const url = new URL(path, HOOTSUITE_HOST);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function describe(status: number, answer: Record<string, unknown> | null): string {
  const errors = (answer as Envelope | null)?.errors;
  const oauth = answer?.error_description ?? answer?.error;
  const message =
    errors
      ?.map((error) => (error.code ? `${error.message} (code ${error.code})` : error.message))
      .filter(Boolean)
      .join("; ") ||
    (typeof oauth === "string" ? oauth : "") ||
    (typeof answer?.detail === "string" ? answer.detail : "") ||
    "no message";
  const limited = status === 429 ? " The rate limit is reached. Try again later." : "";
  return `Hootsuite request failed (${status}): ${message}.${limited}`;
}

/** One call. Returns the JSON answer, or `null` when the answer has no body. */
export async function callHootsuite(
  access: HootsuiteAccess,
  request: HootsuiteRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(request.path, request.query), {
    method: request.method,
    headers: {
      authorization: access.authorization,
      accept: "application/json",
      "user-agent": "zerodot",
      ...(hasBody && { "content-type": "application/json;charset=utf-8" }),
    },
    ...(hasBody && { body: JSON.stringify(request.body) }),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  const text = await response.text();
  let answer: Record<string, unknown> | null = null;
  if (text !== "") {
    try {
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        answer = parsed as Record<string, unknown>;
      }
    } catch {
      answer = null;
    }
  }
  if (!response.ok) throw new Error(describe(response.status, answer));
  return answer;
}

/**
 * The result of one call. Hootsuite wraps a result in `data`. A call with no result gives
 * `{ success: true }`. If some parts failed but others worked, the result is `{ data, errors }`.
 * A SCIM answer has no `data` and is returned as it is.
 */
export function unwrap(answer: Record<string, unknown> | null): unknown {
  if (answer === null) return { success: true };
  if (!("data" in answer) && !("errors" in answer)) return answer;
  const { data, errors } = answer as Envelope;
  if (Array.isArray(errors) && errors.length > 0) {
    if (data === undefined || data === null || (Array.isArray(data) && data.length === 0)) {
      throw new Error(describe(200, answer));
    }
    return { data, errors };
  }
  if (data === undefined || data === null) return { success: true };
  return data;
}

/** A list. Follows the pages until it has `limit` items, or all items when `limit` is null. */
export async function callHootsuiteList(
  access: HootsuiteAccess,
  request: HootsuiteRequest,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  let cursor: string | undefined;
  let startIndex = 1;
  while (items.length < wanted) {
    const size = Math.min(PAGE_SIZE, wanted - items.length);
    const query: Record<string, QueryValue> =
      request.list === "scim"
        ? { ...request.query, count: size, startIndex }
        : { ...request.query, limit: size, cursor };
    const answer = await callHootsuite(access, { ...request, query }, options);
    if (request.list === "scim") {
      const resources = answer?.Resources;
      if (!Array.isArray(resources)) throw new Error("Hootsuite sent no list of resources");
      items.push(...resources);
      const total = typeof answer?.totalResults === "number" ? answer.totalResults : 0;
      startIndex += resources.length;
      if (resources.length === 0 || startIndex > total) break;
    } else {
      const page = (answer as Envelope | null)?.data;
      if (!Array.isArray(page)) throw new Error("Hootsuite sent no list");
      items.push(...page);
      const next = (answer as Envelope).metadata?.cursor?.next;
      if (!next) break;
      cursor = next;
    }
  }
  return items.slice(0, wanted);
}
