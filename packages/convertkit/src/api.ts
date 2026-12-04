// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const CONVERTKIT_CREDENTIAL = "convertkit.apiKey";

export const BASE_URL = "https://api.kit.com";
/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** Kit allows at most 1000 items for each page. */
const PAGE_SIZE = 1000;

export type ConvertkitAccess = { apiKey: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

/** The API key of a credential. */
export function convertkitAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): ConvertkitAccess {
  if (!credential || credential.type !== CONVERTKIT_CREDENTIAL) {
    throw new Error("The node needs a ConvertKit credential");
  }
  const apiKey = credential.data.apiKey;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  return { apiKey: apiKey.trim() };
}

/** An error that Kit gave. */
export class ConvertkitError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ConvertkitError";
    this.status = status;
  }
}

/** Short help for the statuses that people see most. */
const HINTS: Record<number, string> = {
  401: "Kit did not accept the API key",
  403: "The API key cannot use this resource",
  404: "Kit did not find the resource. Check the IDs",
  429: "Kit limits the requests. Try again later",
};

type KitAnswer = Record<string, unknown> & {
  message?: string;
  errors?: unknown;
};

/** The error for an answer with an error status. The text never has the API key. */
export function convertkitErrorOf(
  label: string,
  status: number,
  answer: KitAnswer | null,
  textBody?: string,
) {
  const parts = [`Kit ${label} failed (${status})`];
  if (typeof answer?.message === "string" && answer.message) parts.push(answer.message);
  if (Array.isArray(answer?.errors)) {
    for (const item of answer.errors) {
      if (typeof item === "string" && item) parts.push(item);
      else if (item && typeof item === "object") {
        const msg = (item as { message?: unknown }).message;
        if (typeof msg === "string" && msg) parts.push(msg);
      }
    }
  } else if (answer?.errors && typeof answer.errors === "object") {
    for (const [field, value] of Object.entries(answer.errors as Record<string, unknown>)) {
      if (Array.isArray(value)) {
        for (const msg of value) {
          if (typeof msg === "string" && msg) parts.push(`${field}: ${msg}`);
        }
      } else if (typeof value === "string" && value) {
        parts.push(`${field}: ${value}`);
      }
    }
  } else if (typeof textBody === "string" && textBody.trim() && !answer) {
    parts.push(textBody.trim());
  }
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new ConvertkitError(parts.join(". "), status);
}

export type Call = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** The path after the host, for example `/v4/subscribers`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

function requestSignal(options: CallOptions): AbortSignal {
  return AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
}

/**
 * One call. Kit answers 204 without a body for some deletes.
 * HTTP 429 returns plain text "Retry later" with no Retry-After header.
 */
export async function callConvertkit(
  access: ConvertkitAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const url = new URL(`${BASE_URL}${call.path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  const label = `${call.method} ${call.path.replace(/^\/+/, "").split("/").slice(0, 2).join("/")}`;
  const response = await fetch(url, {
    method: call.method,
    headers: {
      "X-Kit-Api-Key": access.apiKey,
      accept: "application/json",
      ...(call.body ? { "content-type": "application/json" } : {}),
    },
    body: call.body ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: requestSignal(options),
  });

  if (response.status === 429) {
    const text = await response.text().catch(() => "");
    const detail = text.trim() || "Retry later";
    throw new ConvertkitError(`Kit ${label} failed (429). ${detail}. ${HINTS[429]}`, 429);
  }

  if (response.status === 204) return {};

  const text = await response.text();
  let answer: KitAnswer | null = null;
  if (text) {
    try {
      answer = JSON.parse(text) as KitAnswer;
    } catch {
      answer = null;
    }
  }
  if (!response.ok) throw convertkitErrorOf(label, response.status, answer, text);
  return answer ?? {};
}

type PageInfo = { hasNext: boolean; endCursor: string | undefined };

function pageInfo(page: Record<string, unknown>): PageInfo {
  const pagination = page.pagination;
  const source =
    pagination && typeof pagination === "object" ? (pagination as Record<string, unknown>) : page;
  const hasNext = source.has_next_page === true;
  const endCursor =
    typeof source.end_cursor === "string" && source.end_cursor ? source.end_cursor : undefined;
  return { hasNext, endCursor };
}

/**
 * A list. Reads pages with `per_page` and `after` until it has `limit` items, or all items when
 * `limit` is null. The items are in `itemsKey` of each page.
 */
export async function callConvertkitList(
  access: ConvertkitAccess,
  call: Call,
  itemsKey: string,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  let after: string | undefined;
  while (items.length < wanted) {
    const perPage = Math.min(PAGE_SIZE, wanted - items.length);
    const page = await callConvertkit(
      access,
      { ...call, query: { ...call.query, per_page: perPage, after } },
      options,
    );
    const found = page[itemsKey];
    if (!Array.isArray(found) || found.length === 0) break;
    items.push(...found);
    const { hasNext, endCursor } = pageInfo(page);
    if (!hasNext || !endCursor) break;
    after = endCursor;
  }
  return items.slice(0, wanted);
}
