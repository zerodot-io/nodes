// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const SHOPIFY_ACCESS_TOKEN_CREDENTIAL = "shopify.accessToken";
export const SHOPIFY_API_KEY_CREDENTIAL = "shopify.apiKey";
export const SHOPIFY_OAUTH2_CREDENTIAL = "shopify.oauth2";

/** The version of the Admin REST API. Each version works for about one year. */
export const API_VERSION = "2026-10";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** Shopify allows at most 250 items for each page. */
const PAGE_SIZE = 250;

export type ShopifyAccess = {
  /** The shop, such as `my-shop`. */
  shop: string;
  /** The headers that give the authentication. */
  headers: Record<string, string>;
  /** The secret that signs the webhooks. It can be empty. */
  secret: string;
};
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/**
 * The subdomain of a shop. The suffix `.myshopify.com` is removed. Only letters, digits, and
 * dashes are valid, so a value cannot change the host of a request.
 */
export function shopOf(value: unknown): string {
  const shop = text(value)
    .replace(/^https?:\/\//i, "")
    .replace(/\.myshopify\.com\/?$/i, "");
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(shop)) {
    throw new Error('The credential needs a valid "shopSubdomain", without .myshopify.com');
  }
  return shop.toLowerCase();
}

/** The shop, the authentication headers, and the webhook secret of a Shopify credential. */
export function shopifyAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): ShopifyAccess {
  if (!credential) throw new Error("The node needs a Shopify credential");
  const { data } = credential;
  switch (credential.type) {
    case SHOPIFY_ACCESS_TOKEN_CREDENTIAL: {
      const token = text(data.accessToken);
      if (!token) throw new Error('The credential has no "accessToken"');
      return {
        shop: shopOf(data.shopSubdomain),
        headers: { "x-shopify-access-token": token },
        secret: text(data.appSecretKey),
      };
    }
    case SHOPIFY_API_KEY_CREDENTIAL: {
      const key = text(data.apiKey);
      const password = text(data.password);
      if (!key || !password) throw new Error('The credential needs "apiKey" and "password"');
      const basic = Buffer.from(`${key}:${password}`).toString("base64");
      return {
        shop: shopOf(data.shopSubdomain),
        headers: { authorization: `Basic ${basic}` },
        secret: text(data.sharedSecret),
      };
    }
    case SHOPIFY_OAUTH2_CREDENTIAL: {
      const token = text(data.accessToken);
      if (!token) throw new Error("The Shopify credential is not connected to a shop yet");
      return {
        shop: shopOf(data.shopSubdomain),
        headers: { "x-shopify-access-token": token },
        secret: text(data.clientSecret),
      };
    }
    default:
      throw new Error("The node needs a Shopify credential");
  }
}

/** The address of the Admin REST API of a shop. */
export const baseUrl = (shop: string): string =>
  `https://${shop}.myshopify.com/admin/api/${API_VERSION}`;

/** An error that Shopify gave. */
export class ShopifyError extends Error {
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "ShopifyError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/** Short help for the statuses that people see most. */
const HINTS: Record<number, string> = {
  401: "Shopify did not accept the credential",
  402: "The shop is not active. Check the plan of the shop",
  403: "The credential has no access scope for this resource",
  404: "Shopify did not find the resource. Check the IDs and the shop name",
  422: "Shopify did not accept the data",
  429: "Shopify limits the requests. Try again later",
};

type ShopifyAnswer = Record<string, unknown> & { errors?: unknown; error?: unknown };

/** The text of the `errors` of an answer. It is a text, a list, or an object of lists. */
function errorText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(errorText).filter(Boolean).join(", ");
  if (typeof value === "object" && value !== null) {
    return Object.entries(value)
      .map(([key, item]) => `${key}: ${errorText(item)}`)
      .join("; ");
  }
  return "";
}

/** The error for an answer with an error status. The text never has the credential. */
export function shopifyErrorOf(label: string, status: number, answer: ShopifyAnswer | null) {
  const parts = [`Shopify ${label} failed (${status})`];
  const detail = errorText(answer?.errors ?? answer?.error);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new ShopifyError(parts.join(". "), status);
}

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

export type Call = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** The path after the version, for example `/orders.json`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

export type Page = { data: Record<string, unknown>; next: string | null };

/** The `page_info` of the `rel="next"` link of a `Link` header. */
export function nextPageInfo(header: string | null): string | null {
  for (const part of (header ?? "").split(",")) {
    if (!/rel="?next"?/.test(part)) continue;
    const link = /<([^>]+)>/.exec(part)?.[1];
    if (!link) continue;
    try {
      return new URL(link).searchParams.get("page_info");
    } catch {
      return null;
    }
  }
  return null;
}

/** One call. Returns the answer and the `page_info` of the next page, if any. */
export async function fetchShopify(
  access: ShopifyAccess,
  call: Call,
  options: CallOptions,
): Promise<Page> {
  const url = new URL(`${baseUrl(access.shop)}${call.path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  const label = `${call.method} ${call.path.replace(/^\/+/, "").replace(/\.json$/, "")}`;
  const response = await fetch(url, {
    method: call.method,
    headers: {
      ...access.headers,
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
    throw new ShopifyError(`Shopify ${label} failed (429). ${HINTS[429]}.${wait}`, 429, retryAfter);
  }
  const answer = (await response.json().catch(() => null)) as ShopifyAnswer | null;
  if (!response.ok) throw shopifyErrorOf(label, response.status, answer);
  return { data: answer ?? {}, next: nextPageInfo(response.headers.get("link")) };
}

export async function callShopify(
  access: ShopifyAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  return (await fetchShopify(access, call, options)).data;
}

/**
 * A list. Reads pages with the `page_info` of the `Link` header until it has `limit` items, or all
 * items when `limit` is null. A next page takes only `limit`, `fields`, and `page_info`.
 */
export async function callShopifyList(
  access: ShopifyAccess,
  call: Call,
  itemsKey: string,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  let query: Call["query"] = { ...call.query, limit: Math.min(PAGE_SIZE, wanted) };
  while (items.length < wanted) {
    const page = await fetchShopify(access, { ...call, query }, options);
    const found = page.data[itemsKey];
    if (!Array.isArray(found) || found.length === 0) break;
    items.push(...found);
    if (!page.next) break;
    query = {
      page_info: page.next,
      limit: Math.min(PAGE_SIZE, Math.max(1, wanted - items.length)),
      fields: call.query?.fields,
    };
  }
  return items.slice(0, wanted);
}
