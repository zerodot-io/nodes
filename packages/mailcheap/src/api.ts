// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const MAILCHEAP_CREDENTIAL = "mailcheap.apiKey";
export const MAILCHEAP_API = "https://mailcheap.ai/api/v1";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;

export type MailcheapAccess = { apiKey: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

/** The API key of a credential. */
export function mailcheapAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): MailcheapAccess {
  if (!credential || credential.type !== MAILCHEAP_CREDENTIAL) {
    throw new Error("The node needs a MailCheap credential");
  }
  const { apiKey } = credential.data;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  return { apiKey: apiKey.trim() };
}

/** An error that MailCheap gave. `code` is the MailCheap error code, such as `not_found`. */
export class MailcheapError extends Error {
  readonly code: string | undefined;
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, code?: string, retryAfter?: number) {
    super(message);
    this.name = "MailcheapError";
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/** Short help for the errors that people see most. */
const HINTS: Record<string, string> = {
  unauthorized: "MailCheap did not accept the API key. Check the key, or make a new one",
  forbidden: "The key cannot do this action. A signups only key can only add contacts",
  not_found: "MailCheap did not find the resource in this account. Check the ID",
  revision_conflict: "The draft changed. Get the campaign again and use its new revision",
  conflict: "The state of the resource does not allow this action",
  rate_limited: "MailCheap limits the requests. Try again later",
  subscription_required: "The account has no active plan",
  plan_limit_emails: "The plan has not enough emails left this month",
  plan_limit_subscribers: "The account has more active subscribers than the plan allows",
  account_blocked: "MailCheap blocked the account. Only reads and a few actions work",
  sender_not_allowed: "The from address is not the shared address or on a verified domain",
  send_check_failed: "A check before sending failed. Read the message and fix the campaign",
  no_recipients: "Nobody is left to send to",
  unavailable: "A service of MailCheap did not answer. Try again later",
};

type MailcheapAnswer = Record<string, unknown> & {
  error?: { code?: string; message?: string; reason?: string };
};

/** The error for an answer with an error status. The text never has the key. */
export function mailcheapErrorOf(label: string, status: number, answer: MailcheapAnswer | null) {
  const error = answer?.error;
  const code = typeof error?.code === "string" ? error.code : undefined;
  const parts = [`MailCheap ${label} failed (${status})`];
  if (typeof error?.message === "string" && error.message) parts.push(error.message);
  if (typeof error?.reason === "string" && error.reason) parts.push(`Reason: ${error.reason}`);
  const hint = code === undefined ? undefined : HINTS[code];
  if (hint) parts.push(hint);
  if (code !== undefined) parts.push(`Error code ${code}`);
  return new MailcheapError(parts.join(". "), status, code);
}

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

export type Call = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** The path after the API base address, such as `/campaigns/abc`. */
  path: string;
  /** The query of the address. Empty values are left out. */
  query?: Record<string, unknown>;
  /** A JSON body. */
  body?: Record<string, unknown>;
};

/** The query text. Empty values are left out. */
export function searchOf(query: Record<string, unknown> | undefined): URLSearchParams {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  return search;
}

/** One call with a JSON body. HTTP 429 means a rate limit. */
export async function callMailcheap(
  access: MailcheapAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const url = new URL(`${MAILCHEAP_API}${call.path}`);
  for (const [key, value] of searchOf(call.query)) url.searchParams.append(key, value);
  const label = `${call.method} ${call.path.split("/").slice(0, 3).join("/")}`;
  const hasBody = call.body !== undefined && call.method !== "GET" && call.method !== "DELETE";
  const response = await fetch(url, {
    method: call.method,
    headers: {
      authorization: `Bearer ${access.apiKey}`,
      accept: "application/json",
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    body: hasBody ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (response.status === 429) {
    const retryAfter = retryAfterOf(response.headers.get("retry-after"));
    const wait = retryAfter === undefined ? "" : ` Try again in ${retryAfter} seconds`;
    throw new MailcheapError(
      `MailCheap ${label} failed (429). ${HINTS.rate_limited}.${wait}`,
      429,
      "rate_limited",
      retryAfter,
    );
  }
  if (response.status === 204) return {};
  const answer = (await response.json().catch(() => null)) as MailcheapAnswer | null;
  if (!response.ok) throw mailcheapErrorOf(label, response.status, answer);
  return answer ?? {};
}

/**
 * How a list works:
 * - `cursor`: pages with `limit` and `cursor`, and `nextCursor` in the answer.
 * - `limit`: one call with `limit` (at most `pageMax`).
 * - `all`: one call. The API gives all items.
 */
export type ListSpec = {
  itemsKey: string;
  mode: "cursor" | "limit" | "all";
  pageMax?: number;
};

/** A list. Collects `limit` items, or all items when `limit` is null. */
export async function callMailcheapList(
  access: MailcheapAccess,
  call: Call,
  spec: ListSpec,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const pageMax = spec.pageMax ?? 100;
  const itemsOf = (page: Record<string, unknown>): unknown[] => {
    const found = page[spec.itemsKey];
    return Array.isArray(found) ? found : [];
  };

  if (spec.mode !== "cursor") {
    const query =
      spec.mode === "limit" ? { ...call.query, limit: Math.min(pageMax, wanted) } : call.query;
    const page = await callMailcheap(access, { ...call, query }, options);
    return itemsOf(page).slice(0, wanted);
  }

  const items: unknown[] = [];
  let cursor: string | undefined;
  while (items.length < wanted) {
    const page: Record<string, unknown> = await callMailcheap(
      access,
      {
        ...call,
        query: { ...call.query, limit: Math.min(pageMax, wanted - items.length), cursor },
      },
      options,
    );
    items.push(...itemsOf(page));
    const next = page.nextCursor;
    if (typeof next !== "string" || next === "" || next === cursor) break;
    cursor = next;
  }
  return items.slice(0, wanted);
}
