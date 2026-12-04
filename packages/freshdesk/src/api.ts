// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const FRESHDESK_CREDENTIAL = "freshdesk.apiKey";
export const DEFAULT_PER_PAGE = 30;
export const MAX_PER_PAGE = 100;
export const MAX_PAGES = 300;

export type FreshdeskAccess = { baseUrl: string; apiKey: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type QueryValue = string | number | boolean | undefined;
export type Call = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** The path after the API base, for example `/tickets`. */
  path: string;
  query?: Record<string, QueryValue>;
  body?: unknown;
};

export class FreshdeskError extends Error {
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "FreshdeskError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** Normalizes a Freshdesk domain to the API base URL, without a trailing slash. */
export function freshdeskBaseUrl(raw: unknown): string {
  const value = text(raw);
  if (!value) throw new Error('The credential has no "domain"');
  let input = value;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(input)) input = `https://${input}`;
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error('"domain" is not a valid Freshdesk domain');
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error('"domain" must be an http or https address');
  }
  let host = parsed.hostname.toLowerCase();
  if (!host) throw new Error('"domain" is not a valid Freshdesk domain');
  if (!host.includes(".")) host = `${host}.freshdesk.com`;
  return `https://${host}/api/v2`;
}

/** The base URL and API key of a Freshdesk credential. */
export function freshdeskAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): FreshdeskAccess {
  if (!credential || credential.type !== FRESHDESK_CREDENTIAL) {
    throw new Error("The node needs a Freshdesk credential");
  }
  const baseUrl = freshdeskBaseUrl(credential.data.domain);
  const apiKey = text(credential.data.apiKey);
  if (!apiKey) throw new Error('The credential has no "apiKey"');
  return { baseUrl, apiKey };
}

export const basicAuth = (apiKey: string): string =>
  `Basic ${Buffer.from(`${apiKey}:X`).toString("base64")}`;

const HINTS: Record<number, string> = {
  400: "Freshdesk rejected the request. Check the fields",
  401: "Freshdesk did not accept the API key",
  403: "The API key does not have access to this action",
  404: "Freshdesk did not find the resource. Check the ID",
  429: "Freshdesk rate limit reached. Try again later",
};

type FreshdeskErrorBody = {
  description?: string;
  errors?: Array<{ field?: string; message?: string; code?: string }>;
  message?: string;
};

const detailOf = (answer: unknown): string | undefined => {
  if (typeof answer !== "object" || answer === null || Array.isArray(answer)) return undefined;
  const body = answer as FreshdeskErrorBody;
  const parts: string[] = [];
  if (typeof body.description === "string" && body.description.trim()) {
    parts.push(body.description.trim());
  }
  if (Array.isArray(body.errors)) {
    for (const err of body.errors) {
      if (typeof err !== "object" || err === null) continue;
      const field = typeof err.field === "string" ? err.field.trim() : "";
      const message = typeof err.message === "string" ? err.message.trim() : "";
      const code = typeof err.code === "string" ? err.code.trim() : "";
      const detail = [field, message, code].filter(Boolean).join(": ");
      if (detail) parts.push(detail);
    }
  }
  if (parts.length === 0 && typeof body.message === "string" && body.message.trim()) {
    parts.push(body.message.trim());
  }
  return parts.length > 0 ? parts.join("; ") : undefined;
};

const retryAfterOf = (header: string | null): number | undefined => {
  if (header === null) return undefined;
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

/** The error for an answer with an error status. The text never includes the API key. */
export function freshdeskErrorOf(
  label: string,
  status: number,
  answer: unknown,
  retryAfter?: number,
): FreshdeskError {
  const parts = [`Freshdesk ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (retryAfter !== undefined) parts.push(`Retry after ${retryAfter}s`);
  return new FreshdeskError(parts.join(". "), status, retryAfter);
}

function requestSignal(options: CallOptions): AbortSignal {
  return AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
}

function buildUrl(baseUrl: string, call: Call): string {
  const path = call.path.startsWith("/") ? call.path : `/${call.path}`;
  const url = new URL(`${baseUrl}${path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function readBody(response: Response): Promise<unknown> {
  if (response.status === 204) return null;
  const raw = await response.text();
  if (raw === "") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function hasNextLink(response: Response): boolean {
  const link = response.headers.get("link");
  if (!link) return false;
  return /<[^>]+>;\s*rel="?next"?/i.test(link);
}

/** One Freshdesk API call. A 204 or empty body returns `null`. */
export async function callFreshdesk(
  access: FreshdeskAccess,
  call: Call,
  options: CallOptions,
): Promise<unknown> {
  const response = await fetch(buildUrl(access.baseUrl, call), {
    method: call.method,
    headers: {
      authorization: basicAuth(access.apiKey),
      accept: "application/json",
      ...(call.body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: call.body !== undefined ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: requestSignal(options),
  });
  const answer = await readBody(response);
  if (!response.ok) {
    throw freshdeskErrorOf(
      `${call.method} ${call.path}`,
      response.status,
      answer,
      response.status === 429 ? retryAfterOf(response.headers.get("retry-after")) : undefined,
    );
  }
  return answer;
}

export type ListCall = Call & { method: "GET" };

/**
 * Reads pages from a Freshdesk list endpoint. When `limit` is null, follows Link next headers
 * until there are no more pages or the page cap is reached.
 */
export async function callFreshdeskList(
  access: FreshdeskAccess,
  call: ListCall,
  limit: number | null,
  options: CallOptions,
  maxPages = MAX_PAGES,
): Promise<unknown[]> {
  const perPageRaw = call.query?.per_page;
  const perPage =
    typeof perPageRaw === "number" && Number.isInteger(perPageRaw) && perPageRaw > 0
      ? Math.min(perPageRaw, MAX_PER_PAGE)
      : DEFAULT_PER_PAGE;
  // The page size is the same on every page, so page N always starts after page N-1.
  const pageSize = limit === null ? perPage : Math.min(perPage, limit);
  const items: unknown[] = [];
  let page =
    typeof call.query?.page === "number" && Number.isInteger(call.query.page) && call.query.page > 0
      ? call.query.page
      : 1;

  for (let pages = 0; pages < maxPages; pages += 1) {
    if (limit !== null && items.length >= limit) break;
    const response = await fetch(
      buildUrl(access.baseUrl, {
        ...call,
        query: { ...call.query, page, per_page: pageSize },
      }),
      {
        method: "GET",
        headers: {
          authorization: basicAuth(access.apiKey),
          accept: "application/json",
        },
        redirect: "error",
        signal: requestSignal(options),
      },
    );
    const answer = await readBody(response);
    if (!response.ok) {
      throw freshdeskErrorOf(
        `GET ${call.path}`,
        response.status,
        answer,
        response.status === 429 ? retryAfterOf(response.headers.get("retry-after")) : undefined,
      );
    }
    const pageItems = Array.isArray(answer) ? answer : [];
    items.push(...pageItems);
    if (limit !== null && items.length >= limit) break;
    if (pageItems.length < pageSize) break;
    if (!hasNextLink(response)) break;
    page += 1;
  }

  return limit === null ? items : items.slice(0, limit);
}
