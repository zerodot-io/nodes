// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const KLAVIYO_CREDENTIAL = "klaviyo.privateKey";
export const DEFAULT_REVISION = "2026-10-15";
export const BASE_URL = "https://a.klaviyo.com";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** Klaviyo allows at most 100 items for each page on most endpoints. */
const PAGE_SIZE = 100;

export type KlaviyoAccess = { apiKey: string; revision: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

/** The API key and revision of a credential. */
export function klaviyoAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): KlaviyoAccess {
  if (!credential || credential.type !== KLAVIYO_CREDENTIAL) {
    throw new Error("The node needs a Klaviyo credential");
  }
  const apiKey = credential.data.apiKey;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  const revision = credential.data.revision;
  return {
    apiKey: apiKey.trim(),
    revision:
      typeof revision === "string" && revision.trim() !== "" ? revision.trim() : DEFAULT_REVISION,
  };
}

/** An error that Klaviyo gave. */
export class KlaviyoError extends Error {
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "KlaviyoError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/** Short help for the statuses that people see most. */
const HINTS: Record<number, string> = {
  401: "Klaviyo did not accept the API key",
  403: "The API key cannot use this resource",
  404: "Klaviyo did not find the resource. Check the IDs",
  429: "Klaviyo limits the requests. Try again later",
};

type KlaviyoErrorItem = {
  id?: string;
  code?: string;
  title?: string;
  detail?: string;
  source?: unknown;
};
type KlaviyoAnswer = Record<string, unknown> & { errors?: KlaviyoErrorItem[] };

const sourceText = (source: unknown): string | undefined => {
  if (!source || typeof source !== "object") return undefined;
  const record = source as Record<string, unknown>;
  for (const key of ["pointer", "parameter"]) {
    const value = record[key];
    if (typeof value === "string" && value) return value;
  }
  return undefined;
};

/** The error for an answer with an error status. The text never has the API key. */
export function klaviyoErrorOf(
  label: string,
  status: number,
  answer: KlaviyoAnswer | null,
  retryAfter?: number,
) {
  const parts = [`Klaviyo ${label} failed (${status})`];
  if (Array.isArray(answer?.errors)) {
    for (const item of answer.errors) {
      if (typeof item?.title === "string" && item.title) parts.push(item.title);
      if (typeof item?.detail === "string" && item.detail) parts.push(item.detail);
      const source = sourceText(item?.source);
      if (source) parts.push(source);
    }
  }
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (status === 429 && retryAfter !== undefined) {
    parts.push(`Try again in ${retryAfter} seconds`);
  }
  return new KlaviyoError(parts.join(". "), status, retryAfter);
}

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

export type Call = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** The path after the base, for example `/api/profiles`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** Headers for a Klaviyo call. The key never appears in an error message. */
function headersOf(access: KlaviyoAccess, hasBody: boolean): Record<string, string> {
  return {
    authorization: `Klaviyo-API-Key ${access.apiKey}`,
    accept: "application/vnd.api+json",
    revision: access.revision,
    ...(hasBody ? { "content-type": "application/vnd.api+json" } : {}),
  };
}

function urlOf(call: Call): URL {
  const url = new URL(`${BASE_URL}${call.path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url;
}

/**
 * One call. Klaviyo answers 204 without a body for relationship changes and 202 for event create.
 * HTTP 429 means a rate limit.
 */
export async function callKlaviyo(
  access: KlaviyoAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const url = urlOf(call);
  const label = `${call.method} ${call.path.replace(/^\/+/, "").split("/").slice(0, 2).join("/")}`;
  const response = await fetch(url, {
    method: call.method,
    headers: headersOf(access, call.body !== undefined),
    body: call.body ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  const retryAfter = retryAfterOf(response.headers.get("retry-after"));
  if (response.status === 429) {
    throw klaviyoErrorOf(label, 429, null, retryAfter);
  }
  if (response.status === 204) return {};
  const answer = (await response.json().catch(() => null)) as KlaviyoAnswer | null;
  if (!response.ok) throw klaviyoErrorOf(label, response.status, answer, retryAfter);
  return answer ?? {};
}

/**
 * A list. Follows `links.next` until it has `limit` items, or all items when `limit` is null.
 * Klaviyo returns items in `data`.
 */
export async function callKlaviyoList(
  access: KlaviyoAccess,
  call: Call,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  let next: string | null = null;
  let first = true;

  while (items.length < wanted) {
    const pageSize = Math.min(PAGE_SIZE, wanted - items.length);
    let page: Record<string, unknown>;
    if (first) {
      page = await callKlaviyo(
        access,
        { ...call, query: { ...call.query, "page[size]": pageSize } },
        options,
      );
      first = false;
    } else {
      if (!next) break;
      page = await callKlaviyoUrl(access, next, options);
    }

    const found = page.data;
    if (!Array.isArray(found) || found.length === 0) break;
    items.push(...found);

    const links = page.links;
    next =
      links &&
      typeof links === "object" &&
      typeof (links as Record<string, unknown>).next === "string"
        ? ((links as Record<string, unknown>).next as string)
        : null;
    if (!next) break;
  }

  return items.slice(0, wanted);
}

/** A call to an absolute Klaviyo URL, such as `links.next`. */
async function callKlaviyoUrl(
  access: KlaviyoAccess,
  href: string,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const url = new URL(href);
  if (url.origin !== BASE_URL) {
    throw new KlaviyoError("Klaviyo returned a next page outside the API", 500);
  }
  const label = `GET ${url.pathname.replace(/^\/+/, "").split("/").slice(0, 2).join("/")}`;
  const response = await fetch(url, {
    method: "GET",
    headers: headersOf(access, false),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  const retryAfter = retryAfterOf(response.headers.get("retry-after"));
  if (response.status === 429) throw klaviyoErrorOf(label, 429, null, retryAfter);
  if (response.status === 204) return {};
  const answer = (await response.json().catch(() => null)) as KlaviyoAnswer | null;
  if (!response.ok) throw klaviyoErrorOf(label, response.status, answer, retryAfter);
  return answer ?? {};
}
