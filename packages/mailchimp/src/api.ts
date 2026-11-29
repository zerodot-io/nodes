// SPDX-License-Identifier: AGPL-3.0-only
import { createHash } from "node:crypto";
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const MAILCHIMP_CREDENTIAL = "mailchimp.apiKey";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** Mailchimp allows at most 1000 items for each page. */
const PAGE_SIZE = 1000;

export type MailchimpAccess = { apiKey: string; dc: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

/** The data center of an API key: the text after the last dash, such as `us21`. */
export function dataCenterOf(apiKey: string): string {
  const dc = apiKey.slice(apiKey.lastIndexOf("-") + 1);
  if (!apiKey.includes("-") || !/^[a-z]{2,4}\d{1,3}$/.test(dc)) {
    throw new Error('The API key must end with a data center, such as "-us21"');
  }
  return dc;
}

/** The API key and its data center of a credential. */
export function mailchimpAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): MailchimpAccess {
  if (!credential || credential.type !== MAILCHIMP_CREDENTIAL) {
    throw new Error("The node needs a Mailchimp credential");
  }
  const apiKey = credential.data.apiKey;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  const key = apiKey.trim();
  return { apiKey: key, dc: dataCenterOf(key) };
}

/** The base address of the API for a data center. */
export const baseUrl = (dc: string): string => `https://${dc}.api.mailchimp.com/3.0`;

/** The subscriber hash of an email address: the MD5 of the lowercase address. */
export const subscriberHash = (email: string): string =>
  createHash("md5").update(email.trim().toLowerCase()).digest("hex");

/** An error that Mailchimp gave. */
export class MailchimpError extends Error {
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "MailchimpError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/** Short help for the statuses that people see most. */
const HINTS: Record<number, string> = {
  401: "Mailchimp did not accept the API key",
  403: "The API key cannot use this resource",
  404: "Mailchimp did not find the resource. Check the IDs",
  429: "Mailchimp limits the requests. Try again later",
};

type MailchimpAnswer = Record<string, unknown> & {
  title?: string;
  detail?: string;
  status?: number;
  errors?: { field?: string; message?: string }[];
};

/** The error for an answer with an error status. The text never has the API key. */
export function mailchimpErrorOf(label: string, status: number, answer: MailchimpAnswer | null) {
  const parts = [`Mailchimp ${label} failed (${status})`];
  if (typeof answer?.title === "string" && answer.title) parts.push(answer.title);
  if (typeof answer?.detail === "string" && answer.detail) parts.push(answer.detail);
  if (Array.isArray(answer?.errors)) {
    for (const item of answer.errors) {
      if (item?.message) parts.push(item.field ? `${item.field}: ${item.message}` : item.message);
    }
  }
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new MailchimpError(parts.join(". "), status);
}

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

export const basicAuth = (access: MailchimpAccess): string =>
  `Basic ${Buffer.from(`zerodot:${access.apiKey}`).toString("base64")}`;

export type Call = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** The path after `/3.0`, for example `/lists/abc/members`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/**
 * One call. Mailchimp answers 204 without a body for a delete, a send, and a tag change.
 * HTTP 429 means a rate limit.
 */
export async function callMailchimp(
  access: MailchimpAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const url = new URL(`${baseUrl(access.dc)}${call.path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  const label = `${call.method} ${call.path.replace(/^\/+/, "").split("/").slice(0, 1).join("")}`;
  const response = await fetch(url, {
    method: call.method,
    headers: {
      authorization: basicAuth(access),
      accept: "application/json",
      ...(call.body ? { "content-type": "application/json" } : {}),
    },
    body: call.body ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (response.status === 429) {
    const retryAfter = retryAfterOf(response.headers.get("retry-after"));
    const wait = retryAfter === undefined ? "" : ` Try again in ${retryAfter} seconds`;
    throw new MailchimpError(
      `Mailchimp ${label} failed (429). ${HINTS[429]}.${wait}`,
      429,
      retryAfter,
    );
  }
  if (response.status === 204) return {};
  const answer = (await response.json().catch(() => null)) as MailchimpAnswer | null;
  if (!response.ok) throw mailchimpErrorOf(label, response.status, answer);
  return answer ?? {};
}

/**
 * A list. Reads pages with `count` and `offset` until it has `limit` items, or all items when
 * `limit` is null. The items are in `itemsKey` of each page.
 */
export async function callMailchimpList(
  access: MailchimpAccess,
  call: Call,
  itemsKey: string,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  while (items.length < wanted) {
    const count = Math.min(PAGE_SIZE, wanted - items.length);
    const page = await callMailchimp(
      access,
      { ...call, query: { ...call.query, count, offset: items.length } },
      options,
    );
    const found = page[itemsKey];
    if (!Array.isArray(found) || found.length === 0) break;
    items.push(...found);
    const total = page.total_items;
    if (found.length < count || (typeof total === "number" && items.length >= total)) break;
  }
  return items.slice(0, wanted);
}
