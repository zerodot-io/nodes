// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const DRIP_CREDENTIAL = "drip.apiToken";
export const BASE_URL = "https://api.getdrip.com";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** Drip allows at most 1000 items for each page. */
const PAGE_SIZE = 1000;

export type DripAccess = { apiKey: string; accountId: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

/** The API key and account ID of a credential. */
export function dripAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): DripAccess {
  if (!credential || credential.type !== DRIP_CREDENTIAL) {
    throw new Error("The node needs a Drip credential");
  }
  const apiKey = credential.data.apiKey;
  const accountId = credential.data.accountId;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  if (typeof accountId !== "string" || accountId.trim() === "") {
    throw new Error('The credential has no "accountId"');
  }
  return { apiKey: apiKey.trim(), accountId: accountId.trim() };
}

/** An error that Drip gave. */
export class DripError extends Error {
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "DripError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const HINTS: Record<number, string> = {
  401: "Drip did not accept the API key",
  403: "The API key cannot use this resource",
  404: "Drip did not find the resource. Check the IDs",
  422: "Drip could not process the request. Check the fields",
  429: "Drip limits the requests. Try again later",
};

type DripAnswer = Record<string, unknown> & {
  errors?: { code?: string; attribute?: string; message?: string }[];
  error?: string;
  message?: string;
};

/** The error for an answer with an error status. The text never has the API key. */
export function dripErrorOf(label: string, status: number, answer: DripAnswer | null) {
  const parts = [`Drip ${label} failed (${status})`];
  if (typeof answer?.error === "string" && answer.error) parts.push(answer.error);
  if (typeof answer?.message === "string" && answer.message) parts.push(answer.message);
  if (Array.isArray(answer?.errors)) {
    for (const item of answer.errors) {
      if (!item?.message) continue;
      parts.push(item.attribute ? `${item.attribute}: ${item.message}` : item.message);
    }
  }
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new DripError(parts.join(". "), status);
}

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

export const basicAuth = (access: DripAccess): string =>
  `Basic ${Buffer.from(`${access.apiKey}:`).toString("base64")}`;

export type Call = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** The path after the base, for example `/v2/123/subscribers`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/**
 * One call. Drip answers 204 without a body for some operations. 201 with an empty
 * object is returned as-is. HTTP 429 means a rate limit.
 */
export async function callDrip(
  access: DripAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const url = new URL(`${BASE_URL}${call.path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  const label = `${call.method} ${call.path.replace(/^\/+/, "").split("/").slice(0, 3).join("/")}`;
  const response = await fetch(url, {
    method: call.method,
    headers: {
      authorization: basicAuth(access),
      accept: "application/json",
      "user-agent": "zerodot",
      ...(call.body ? { "content-type": "application/json" } : {}),
    },
    body: call.body ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (response.status === 429) {
    const retryAfter = retryAfterOf(response.headers.get("retry-after"));
    const wait = retryAfter === undefined ? "" : ` Try again in ${retryAfter} seconds`;
    throw new DripError(`Drip ${label} failed (429). ${HINTS[429]}.${wait}`, 429, retryAfter);
  }
  if (response.status === 204) return {};
  const answer = (await response.json().catch(() => null)) as DripAnswer | null;
  if (!response.ok) throw dripErrorOf(label, response.status, answer);
  return answer ?? {};
}

/**
 * A list. Reads pages with `page` and `per_page` until it has `limit` items, or all items when
 * `limit` is null. The items are in `itemsKey` of each page. Drip reports `meta.total_pages`.
 */
export async function callDripList(
  access: DripAccess,
  call: Call,
  itemsKey: string,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  // per_page stays the same on every page, so page N always starts after page N-1.
  const perPage = Math.min(PAGE_SIZE, wanted);
  let page = 1;
  while (items.length < wanted) {
    const data = await callDrip(
      access,
      { ...call, query: { ...call.query, page, per_page: perPage } },
      options,
    );
    const found = data[itemsKey];
    if (!Array.isArray(found) || found.length === 0) break;
    items.push(...found);
    const meta = data.meta as { total_pages?: unknown } | undefined;
    const totalPages = typeof meta?.total_pages === "number" ? meta.total_pages : undefined;
    if (totalPages !== undefined) {
      if (page >= totalPages) break;
    } else if (found.length < perPage) {
      break;
    }
    page += 1;
  }
  return items.slice(0, wanted);
}
