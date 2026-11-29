// SPDX-License-Identifier: AGPL-3.0-only
import { createHash } from "node:crypto";
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const WOOCOMMERCE_CREDENTIAL = "woocommerce.api";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** WooCommerce allows at most 100 items for each page. */
export const PAGE_SIZE = 100;

export type WooAccess = {
  /** The address of the store, with no `/` at the end. */
  url: string;
  consumerKey: string;
  consumerSecret: string;
  /** On: send the key and the secret in the query. Off: send them as Basic auth. */
  inQuery: boolean;
};
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

/** The address of the store, checked. Only `http` and `https` are allowed. */
export function storeUrlOf(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    throw new Error('The "url" of the credential is not an address, such as https://example.com');
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error('The "url" of the credential must start with https:// or http://');
  }
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
}

/** The store address, the key, and the secret of a credential. */
export function wooAccess(credential: Pick<ResolvedCredential, "type" | "data"> | null): WooAccess {
  if (!credential || credential.type !== WOOCOMMERCE_CREDENTIAL) {
    throw new Error("The node needs a WooCommerce credential");
  }
  const { url, consumerKey, consumerSecret, includeCredentialsInQuery } = credential.data;
  for (const [name, value] of [
    ["url", url],
    ["consumerKey", consumerKey],
    ["consumerSecret", consumerSecret],
  ] as const) {
    if (typeof value !== "string" || value.trim() === "") {
      throw new Error(`The credential has no "${name}"`);
    }
  }
  return {
    url: storeUrlOf(String(url)),
    consumerKey: String(consumerKey).trim(),
    consumerSecret: String(consumerSecret).trim(),
    inQuery: includeCredentialsInQuery === true || includeCredentialsInQuery === "true",
  };
}

/** The base address of the REST API of a store. */
export const baseUrl = (access: WooAccess): string => `${access.url}/wp-json/wc/v3`;

/**
 * The secret of the webhooks. It comes from the key and the secret of the credential, so the
 * trigger needs no stored value to check a signature.
 */
export const webhookSecretOf = (access: WooAccess): string =>
  createHash("sha256")
    .update(`zerodot-woocommerce:${access.consumerKey}:${access.consumerSecret}`)
    .digest("hex");

/** An error that WooCommerce gave. */
export class WooError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "WooError";
    this.status = status;
  }
}

/** Short help for the statuses that people see most. */
const HINTS: Record<number, string> = {
  401: "WooCommerce did not accept the consumer key and secret",
  403: "The key cannot use this resource. Check the permissions of the key",
  404: "WooCommerce did not find the resource. Check the IDs and the store address",
  429: "WooCommerce limits the requests. Try again later",
};

type WooAnswer = { code?: string; message?: string };

/** The error for an answer with an error status. The text never has the key or the secret. */
export function wooErrorOf(label: string, status: number, answer: unknown): WooError {
  const parts = [`WooCommerce ${label} failed (${status})`];
  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    const { code, message } = answer as WooAnswer;
    if (typeof message === "string" && message) parts.push(message.replace(/<[^>]*>/g, "").trim());
    if (typeof code === "string" && code) parts.push(`code: ${code}`);
  }
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new WooError(parts.join(". "), status);
}

export const basicAuth = (access: WooAccess): string =>
  `Basic ${Buffer.from(`${access.consumerKey}:${access.consumerSecret}`).toString("base64")}`;

export type Call = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** The path after `/wp-json/wc/v3`, for example `/products/12`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** One call. The answer is the JSON of WooCommerce: an object, or a list for a list call. */
export async function callWoo(
  access: WooAccess,
  call: Call,
  options: CallOptions,
): Promise<unknown> {
  const url = new URL(`${baseUrl(access)}${call.path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  if (access.inQuery) {
    url.searchParams.set("consumer_key", access.consumerKey);
    url.searchParams.set("consumer_secret", access.consumerSecret);
  }
  const label = `${call.method} ${call.path.replace(/^\/+/, "").split("/").slice(0, 1).join("")}`;
  const response = await fetch(url, {
    method: call.method,
    headers: {
      accept: "application/json",
      ...(access.inQuery ? {} : { authorization: basicAuth(access) }),
      ...(call.body ? { "content-type": "application/json" } : {}),
    },
    body: call.body ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (response.status === 204) return {};
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) throw wooErrorOf(label, response.status, answer);
  return answer ?? {};
}

/** An object answer. A call that gives a list fails here. */
export async function callWooObject(
  access: WooAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const answer = await callWoo(access, call, options);
  return typeof answer === "object" && answer !== null && !Array.isArray(answer)
    ? (answer as Record<string, unknown>)
    : {};
}

/**
 * A list. Reads pages with `per_page` and `page` until it has `limit` items, or all items when
 * `limit` is null. A page with fewer items than `per_page` is the last page.
 */
export async function callWooList(
  access: WooAccess,
  call: Call,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  // The page size stays the same, so the page numbers match.
  const size = Math.min(PAGE_SIZE, wanted);
  let page = 1;
  while (items.length < wanted) {
    const answer = await callWoo(
      access,
      { ...call, query: { ...call.query, per_page: size, page } },
      options,
    );
    if (!Array.isArray(answer) || answer.length === 0) break;
    items.push(...answer);
    if (answer.length < size) break;
    page += 1;
  }
  return items.slice(0, wanted);
}
