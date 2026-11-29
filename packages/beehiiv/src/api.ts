// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const BEEHIIV_CREDENTIAL = "beehiiv.apiKey";
export const BEEHIIV_API = "https://api.beehiiv.com/v2";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** The most items that beehiiv gives in one page. */
const PAGE_SIZE = 100;
/** The most times that a call waits for a 202 answer ("still being made"). */
const MAX_PENDING_TRIES = 4;
/** The longest wait for a 202 answer, in seconds. */
const MAX_PENDING_WAIT = 10;

export type BeehiivAccess = { apiKey: string; webhookSecret?: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The API key (and the optional webhook signing secret) of a credential. */
export function beehiivAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): BeehiivAccess {
  if (!credential || credential.type !== BEEHIIV_CREDENTIAL) {
    throw new Error("The node needs a beehiiv credential");
  }
  const apiKey = text(credential.data.apiKey);
  if (!apiKey) throw new Error('The credential has no "apiKey"');
  return { apiKey, webhookSecret: text(credential.data.webhookSecret) };
}

/** An error that beehiiv gave. `retryAfter` is in seconds. */
export class BeehiivError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, code?: string, retryAfter?: number) {
    super(message);
    this.name = "BeehiivError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

/** Short help for the errors that people see most. */
const HINTS: Record<number, string> = {
  401: "beehiiv did not accept the API key",
  403: "The API key cannot do this. Check the plan of the publication and the key",
  404: "beehiiv did not find the resource. Check the IDs",
  429: "beehiiv limits the requests. Try again later",
};

type ErrorDetail = { message?: unknown; code?: unknown };
type BeehiivAnswer = Record<string, unknown> & {
  status?: number;
  statusText?: string;
  errors?: ErrorDetail[];
};

/** The error for an answer with an error status. The text never has the key. */
export function beehiivErrorOf(label: string, status: number, answer: BeehiivAnswer | null) {
  const parts = [`beehiiv ${label} failed (${status})`];
  let code: string | undefined;
  const details = Array.isArray(answer?.errors) ? answer.errors : [];
  for (const detail of details) {
    if (typeof detail.message === "string" && detail.message) parts.push(detail.message);
    if (code === undefined && typeof detail.code === "string") code = detail.code;
  }
  if (details.length === 0 && typeof answer?.statusText === "string" && answer.statusText) {
    parts.push(answer.statusText);
  }
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (code) parts.push(`Error code ${code}`);
  return new BeehiivError(parts.join(". "), status, code);
}

export type QueryValue = string | number | boolean | readonly string[] | undefined;
export type Query = Record<string, QueryValue>;

export type Call = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Starts with `/`, for example `/publications`. */
  path: string;
  query?: Query;
  body?: Record<string, unknown>;
};

/** The address of a call. An array repeats its key. Empty values are left out. */
export function urlOf(call: Call): URL {
  const url = new URL(`${BEEHIIV_API}${call.path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    if (typeof value === "object") {
      for (const entry of value) url.searchParams.append(key, entry);
    } else {
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}

/** Seconds from a `Retry-After` header. */
const secondsOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && header.trim() !== "" && Number.isFinite(seconds) && seconds >= 0
    ? seconds
    : undefined;
};

const sleep = (seconds: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, seconds * 1000);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });

/**
 * One call. A 204 answer has no body. HTTP 429 means a rate limit. A 202 answer means that
 * beehiiv still makes the data, so the call waits for `Retry-After` and tries again.
 */
export async function callBeehiiv(
  access: BeehiivAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const url = urlOf(call);
  const label = `${call.method} ${call.path.split("/").filter(Boolean).slice(-1)[0] ?? ""}`;
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, {
      method: call.method,
      headers: {
        authorization: `Bearer ${access.apiKey}`,
        accept: "application/json",
        ...(call.body ? { "content-type": "application/json" } : {}),
      },
      body: call.body ? JSON.stringify(call.body) : undefined,
      redirect: "error",
      signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
    });
    if (response.status === 429) {
      const retryAfter = secondsOf(response.headers.get("retry-after"));
      const reset = secondsOf(response.headers.get("ratelimit-reset"));
      const wait =
        retryAfter ?? (reset === undefined ? undefined : Math.max(0, reset - Date.now() / 1000));
      const note = wait === undefined ? "" : ` Try again in ${Math.ceil(wait)} seconds`;
      throw new BeehiivError(
        `beehiiv ${label} failed (429). ${HINTS[429]}.${note}`,
        429,
        undefined,
        wait,
      );
    }
    if (response.status === 204) return {};
    const answer = (await response.json().catch(() => null)) as BeehiivAnswer | null;
    if (response.status === 202) {
      if (attempt >= MAX_PENDING_TRIES) {
        throw new BeehiivError(
          `beehiiv ${label} is not ready (202). Try again in a few seconds`,
          202,
        );
      }
      const wait = secondsOf(response.headers.get("retry-after")) ?? 1;
      await sleep(Math.min(wait, MAX_PENDING_WAIT), options.signal);
      continue;
    }
    if (!response.ok) throw beehiivErrorOf(label, response.status, answer);
    return answer ?? {};
  }
}

/**
 * A list. beehiiv has two kinds of paging. A cursor answer has `has_more` and `next_cursor`.
 * An offset answer has `page` and `total_pages`. This follows the kind that the answer shows,
 * until it has `limit` items, or all items when `limit` is null.
 */
export async function callBeehiivList(
  access: BeehiivAccess,
  call: Call,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const size = Math.min(PAGE_SIZE, wanted);
  const items: unknown[] = [];
  let cursor: string | undefined;
  let page = 1;
  while (items.length < wanted) {
    const answer: Record<string, unknown> = await callBeehiiv(
      access,
      {
        ...call,
        query: {
          ...call.query,
          limit: size,
          cursor,
          page: cursor || page === 1 ? undefined : page,
        },
      },
      options,
    );
    const found = answer.data;
    if (!Array.isArray(found) || found.length === 0) break;
    items.push(...found);
    if (typeof answer.has_more === "boolean") {
      const next = answer.next_cursor;
      if (!answer.has_more || typeof next !== "string" || next === "") break;
      cursor = next;
    } else {
      const current = typeof answer.page === "number" ? answer.page : page;
      const total = typeof answer.total_pages === "number" ? answer.total_pages : current;
      if (current >= total) break;
      page = current + 1;
    }
  }
  return items.slice(0, wanted);
}
