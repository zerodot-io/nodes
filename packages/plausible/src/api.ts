// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const PLAUSIBLE_CREDENTIAL = "plausible.apiKey";
export const DEFAULT_BASE_URL = "https://plausible.io";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;

export type PlausibleAccess = { apiKey: string; baseUrl: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

/** The API key and the base address of a credential. */
export function plausibleAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): PlausibleAccess {
  if (!credential || credential.type !== PLAUSIBLE_CREDENTIAL) {
    throw new Error("The node needs a Plausible credential");
  }
  const { apiKey, baseUrl } = credential.data;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  const raw = typeof baseUrl === "string" && baseUrl.trim() !== "" ? baseUrl.trim() : null;
  const base = (raw ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) {
    throw new Error('The "baseUrl" must start with http:// or https://');
  }
  return { apiKey: apiKey.trim(), baseUrl: base };
}

/** An error that Plausible gave. */
export class PlausibleError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "PlausibleError";
    this.status = status;
  }
}

/** Short help for the errors that people see most. */
const HINTS: Record<number, string> = {
  401: "Plausible did not accept the API key. Check the key, or make a new one",
  402: "The plan of the account does not include this API",
  403: "The key cannot do this action. Sites API actions need a Sites API key",
  404: "Plausible did not find the resource. Check the site ID",
  429: "Plausible limits the requests. Try again later",
};

type PlausibleAnswer = { error?: unknown; message?: unknown };

/** The error for an answer with an error status. The text never has the key. */
export function plausibleErrorOf(label: string, status: number, answer: unknown) {
  const body = typeof answer === "object" && answer !== null ? (answer as PlausibleAnswer) : null;
  const detail = body?.error ?? body?.message;
  const parts = [`Plausible ${label} failed (${status})`];
  if (typeof detail === "string" && detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new PlausibleError(parts.join(". "), status);
}

export type Call = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** The path after the base address, such as `/api/v1/sites`. */
  path: string;
  /** The query of the address. Empty values are left out. */
  query?: Record<string, unknown>;
  /** A JSON body. */
  body?: Record<string, unknown>;
  /** More headers. */
  headers?: Record<string, string>;
  /** `false`: do not send the API key. The Events API and the health check need no key. */
  auth?: boolean;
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

/** One call. The answer is an object. Other JSON, such as a number, goes in `value`. */
export async function callPlausible(
  access: PlausibleAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const url = new URL(`${access.baseUrl}${call.path}`);
  for (const [key, value] of searchOf(call.query)) url.searchParams.append(key, value);
  const label = `${call.method} ${call.path.split("/").slice(0, 4).join("/")}`;
  const hasBody = call.body !== undefined && call.method !== "GET";
  const response = await fetch(url, {
    method: call.method,
    headers: {
      accept: "application/json",
      ...(call.auth === false ? {} : { authorization: `Bearer ${access.apiKey}` }),
      ...(hasBody ? { "content-type": "application/json" } : {}),
      ...call.headers,
    },
    body: hasBody ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  const answer: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw plausibleErrorOf(label, response.status, answer);
  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null || answer === undefined ? {} : { value: answer };
}

/** A list with cursor pages. `after` in `meta` of the answer is the cursor of the next page. */
export type ListSpec = {
  itemsKey: string;
  mode: "cursor" | "all";
  pageMax?: number;
};

/** A list. Collects `limit` items, or all items when `limit` is null. */
export async function callPlausibleList(
  access: PlausibleAccess,
  call: Call,
  spec: ListSpec,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const itemsOf = (page: Record<string, unknown>): unknown[] => {
    const found = page[spec.itemsKey];
    return Array.isArray(found) ? found : [];
  };

  if (spec.mode === "all") {
    const page = await callPlausible(access, call, options);
    return itemsOf(page).slice(0, wanted);
  }

  // The limit must stay the same on every page.
  const pageSize = Math.min(spec.pageMax ?? 100, wanted);
  const items: unknown[] = [];
  let after: string | undefined;
  while (items.length < wanted) {
    const page: Record<string, unknown> = await callPlausible(
      access,
      { ...call, query: { ...call.query, limit: pageSize, after } },
      options,
    );
    items.push(...itemsOf(page));
    const meta = page.meta;
    const next =
      typeof meta === "object" && meta !== null ? (meta as { after?: unknown }).after : undefined;
    if (typeof next !== "string" || next === "" || next === after) break;
    after = next;
  }
  return items.slice(0, wanted);
}
