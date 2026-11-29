// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const WORDPRESS_CREDENTIAL = "wordpress.applicationPassword";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** The most items that WordPress gives in one page. */
const PAGE_SIZE = 100;

export type WordPressAccess = { siteUrl: string; username: string; applicationPassword: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The site address without a trailing slash. Only http and https are allowed. */
export function siteUrlOf(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('The credential "siteUrl" is not a valid address');
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error('The credential "siteUrl" must start with http:// or https://');
  }
  if (url.username || url.password) {
    throw new Error('The credential "siteUrl" must not have a user name or a password');
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

/** The site, the user name, and the application password of a credential. */
export function wordpressAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): WordPressAccess {
  if (!credential || credential.type !== WORDPRESS_CREDENTIAL) {
    throw new Error("The node needs a WordPress credential");
  }
  const siteUrl = text(credential.data.siteUrl);
  if (!siteUrl) throw new Error('The credential has no "siteUrl"');
  const username = text(credential.data.username);
  if (!username) throw new Error('The credential has no "username"');
  const applicationPassword = text(credential.data.applicationPassword);
  if (!applicationPassword) throw new Error('The credential has no "applicationPassword"');
  return { siteUrl: siteUrlOf(siteUrl), username, applicationPassword };
}

/** An error that WordPress gave. `retryAfter` is in seconds. */
export class WordPressError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, code?: string, retryAfter?: number) {
    super(message);
    this.name = "WordPressError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

/** Short help for the errors that people see most. */
const HINTS: Record<number, string> = {
  401: "WordPress did not accept the user name or the application password",
  403: "The user cannot do this. Check the role of the user",
  404: "WordPress did not find the resource. Check the IDs and that the REST API is on",
  429: "The site limits the requests. Try again later",
};

type WordPressAnswer = {
  code?: unknown;
  message?: unknown;
  data?: { status?: unknown; params?: unknown };
};

/** The error for an answer with an error status. The text never has the password. */
export function wordpressErrorOf(label: string, status: number, answer: WordPressAnswer | null) {
  const parts = [`WordPress ${label} failed (${status})`];
  if (typeof answer?.message === "string" && answer.message) {
    parts.push(answer.message.replace(/<[^>]*>/g, "").trim());
  }
  const params = answer?.data?.params;
  if (params && typeof params === "object") {
    for (const [name, reason] of Object.entries(params)) {
      if (typeof reason === "string" && reason) parts.push(`${name}: ${reason}`);
    }
  }
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  const code = typeof answer?.code === "string" && answer.code ? answer.code : undefined;
  if (code) parts.push(`Error code ${code}`);
  return new WordPressError(parts.join(". "), status, code);
}

export type QueryValue = string | number | boolean | readonly string[] | undefined;
export type Query = Record<string, QueryValue>;

export type Call = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Starts with `/`, for example `/posts`. The path is below `/wp-json/wp/v2`. */
  path: string;
  query?: Query;
  body?: Record<string, unknown>;
  /** Raw bytes for an upload. Use it with `headers`. It is not for a JSON body. */
  rawBody?: Uint8Array;
  /** More headers, for example `content-type` of an upload. */
  headers?: Record<string, string>;
};

/** The address of a call. An array becomes a list with commas. Empty values are left out. */
export function urlOf(access: Pick<WordPressAccess, "siteUrl">, call: Call): URL {
  const url = new URL(`${access.siteUrl}/wp-json/wp/v2${call.path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    if (typeof value === "object") {
      if (value.length > 0) url.searchParams.set(key, value.join(","));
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

type Sent = { body: unknown; headers: Headers };

async function send(access: WordPressAccess, call: Call, options: CallOptions): Promise<Sent> {
  const url = urlOf(access, call);
  const label = `${call.method} ${call.path.split("/").filter(Boolean)[0] ?? ""}`;
  const login = Buffer.from(`${access.username}:${access.applicationPassword}`).toString("base64");
  let response: Response;
  try {
    response = await fetch(url, {
      method: call.method,
      headers: {
        authorization: `Basic ${login}`,
        accept: "application/json",
        ...(call.body ? { "content-type": "application/json" } : {}),
        ...call.headers,
      },
      body: call.rawBody ?? (call.body ? JSON.stringify(call.body) : undefined),
      redirect: "error",
      signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
    });
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    if (error instanceof TypeError && /redirect/i.test(`${error.message} ${cause}`)) {
      throw new WordPressError(
        `WordPress ${label} failed. The site redirected the call. Use the final https URL of the site`,
        0,
      );
    }
    throw error;
  }
  if (response.status === 429) {
    const wait = secondsOf(response.headers.get("retry-after"));
    const note = wait === undefined ? "" : ` Try again in ${Math.ceil(wait)} seconds`;
    throw new WordPressError(
      `WordPress ${label} failed (429). ${HINTS[429]}.${note}`,
      429,
      undefined,
      wait,
    );
  }
  if (response.status === 204) return { body: {}, headers: response.headers };
  const raw = await response.text();
  let body: unknown = null;
  let isJson = true;
  try {
    body = JSON.parse(raw);
  } catch {
    isJson = false;
  }
  if (!response.ok) {
    const answer = body && typeof body === "object" ? (body as WordPressAnswer) : null;
    throw wordpressErrorOf(label, response.status, answer);
  }
  if (!isJson) {
    throw new WordPressError(
      `WordPress ${label} failed (${response.status}). The REST API did not answer with JSON. Check the site URL and the permalinks`,
      response.status,
    );
  }
  return { body: body ?? {}, headers: response.headers };
}

/** One call. A 204 answer has no body. HTTP 429 means a rate limit. */
export async function callWordPress(
  access: WordPressAccess,
  call: Call,
  options: CallOptions,
): Promise<unknown> {
  return (await send(access, call, options)).body;
}

/**
 * A list. WordPress pages with `page` and `per_page`, and says the page count in the
 * `X-WP-TotalPages` header. When the call has an `offset`, the offset moves on and `page` is not
 * used. An answer that is an object (types, taxonomies, statuses) gives its values. When
 * `paged` is false the endpoint has no paging, so the call is made once.
 * This gives `limit` items, or all items when `limit` is null.
 */
export async function callWordPressList(
  access: WordPressAccess,
  call: Call,
  limit: number | null,
  options: CallOptions,
  paged = true,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  if (!paged) {
    const { body } = await send(access, call, options);
    const all = Array.isArray(body)
      ? body
      : body && typeof body === "object"
        ? Object.values(body)
        : [];
    return all.slice(0, wanted);
  }
  const size = Math.min(PAGE_SIZE, wanted);
  const offset = call.query?.offset;
  const base = typeof offset === "number" ? offset : undefined;
  const items: unknown[] = [];
  let page = 1;
  while (items.length < wanted) {
    const { body, headers } = await send(
      access,
      {
        ...call,
        query: {
          ...call.query,
          per_page: size,
          page: base === undefined ? page : undefined,
          offset: base === undefined ? undefined : base + items.length,
        },
      },
      options,
    );
    if (!Array.isArray(body) || body.length === 0) break;
    items.push(...body);
    const total = Number(headers.get("x-wp-totalpages"));
    if (base === undefined && Number.isFinite(total) && total > 0) {
      if (page >= total) break;
    } else if (body.length < size) {
      break;
    }
    page += 1;
  }
  return items.slice(0, wanted);
}
