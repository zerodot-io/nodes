// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const BREVO_CREDENTIAL = "brevo.apiKey";
export const BREVO_API = "https://api.brevo.com/v3";

/** The most items that "return all" collects. */
export const MAX_ITEMS = 5000;
/** Brevo allows up to 1000 contacts per page, but keep pages moderate. */
const PAGE_SIZE = 100;

export type BrevoAccess = { apiKey: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The API key of a credential. */
export function brevoAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): BrevoAccess {
  if (!credential || credential.type !== BREVO_CREDENTIAL) {
    throw new Error("The node needs a Brevo credential");
  }
  const apiKey = text(credential.data.apiKey);
  if (!apiKey) throw new Error('The credential has no "apiKey"');
  return { apiKey };
}

/** An error that Brevo gave. `retryAfter` is in seconds. */
export class BrevoError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, code?: string, retryAfter?: number) {
    super(message);
    this.name = "BrevoError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

const HINTS: Record<number, string> = {
  400: "Check the request fields",
  401: "Brevo did not accept the API key",
  403: "The API key cannot do this",
  404: "Brevo did not find the resource. Check the identifier",
  429: "Brevo limits the requests. Try again later",
};

type BrevoAnswer = Record<string, unknown> & {
  code?: unknown;
  message?: unknown;
};

/** Seconds from a `Retry-After` header. */
const secondsOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && header.trim() !== "" && Number.isFinite(seconds) && seconds >= 0
    ? seconds
    : undefined;
};

/** The error for an answer with an error status. The text never has the key. */
export function brevoErrorOf(label: string, status: number, answer: BrevoAnswer | null) {
  const parts = [`Brevo ${label} failed (${status})`];
  const code = typeof answer?.code === "string" && answer.code ? answer.code : undefined;
  const message =
    typeof answer?.message === "string" && answer.message ? answer.message : undefined;
  if (message) parts.push(message);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (code) parts.push(`Error code ${code}`);
  return new BrevoError(parts.join(". "), status, code);
}

export type QueryValue = string | number | boolean | undefined;
export type Query = Record<string, QueryValue>;

export type Call = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Starts with `/`, for example `/contacts`. */
  path: string;
  query?: Query;
  body?: Record<string, unknown>;
};

/** The address of a call. Empty values are left out. */
export function urlOf(call: Call): URL {
  const url = new URL(`${BREVO_API}${call.path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url;
}

/**
 * One call. A 204 answer has no body. HTTP 429 means a rate limit.
 */
export async function callBrevo(
  access: BrevoAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const url = urlOf(call);
  const label = `${call.method} ${call.path.split("/").filter(Boolean).slice(-1)[0] ?? ""}`;
  const response = await fetch(url, {
    method: call.method,
    headers: {
      "api-key": access.apiKey,
      accept: "application/json",
      ...(call.body ? { "content-type": "application/json" } : {}),
    },
    body: call.body ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  if (response.status === 429) {
    const retryAfter = secondsOf(response.headers.get("retry-after"));
    const note = retryAfter === undefined ? "" : ` Try again in ${Math.ceil(retryAfter)} seconds`;
    throw new BrevoError(
      `Brevo ${label} failed (429). ${HINTS[429]}.${note}`,
      429,
      undefined,
      retryAfter,
    );
  }

  if (response.status === 204) return {};

  const answer = (await response.json().catch(() => null)) as BrevoAnswer | null;
  if (!response.ok) throw brevoErrorOf(label, response.status, answer);
  return answer ?? {};
}

/**
 * A list with offset pagination. Brevo returns `{ [key]: [...], count }`.
 * This follows pages until it has `limit` items, or all items when `limit` is null.
 */
export async function callBrevoList(
  access: BrevoAccess,
  call: Call,
  key: string,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const size = Math.min(PAGE_SIZE, wanted);
  const items: unknown[] = [];
  let offset = typeof call.query?.offset === "number" ? call.query.offset : 0;

  while (items.length < wanted) {
    const requested = Math.min(size, wanted - items.length);
    const answer = await callBrevo(
      access,
      {
        ...call,
        query: {
          ...call.query,
          limit: requested,
          offset,
        },
      },
      options,
    );
    const found = answer[key];
    const batch = Array.isArray(found) ? found : [];
    items.push(...batch);
    const count = typeof answer.count === "number" ? answer.count : undefined;
    offset += batch.length;
    if (batch.length === 0) break;
    if (count !== undefined) {
      if (offset >= count) break;
    } else if (batch.length < requested) {
      break;
    }
  }

  return items.slice(0, wanted);
}
