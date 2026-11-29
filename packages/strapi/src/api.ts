// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const STRAPI_API_TOKEN = "strapi.apiToken";
export const STRAPI_PASSWORD = "strapi.password";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** The most items that Strapi gives in one page. This is the default of `api.rest.maxLimit`. */
const PAGE_SIZE = 100;

export type StrapiVersion = "v5" | "v4";
export type StrapiAccess = {
  kind: "apiToken" | "password";
  /** The address of the server, without a trailing `/` and without `/api`. */
  baseUrl: string;
  version: StrapiVersion;
  apiToken?: string;
  identifier?: string;
  password?: string;
  /** The header that Strapi sends with each webhook. Only the trigger needs it. */
  webhookHeader: string;
  webhookSecret?: string;
};
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export const DEFAULT_WEBHOOK_HEADER = "authorization";

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The address of the server. Only http and https are valid. A path stays, `/api` goes. */
export function baseUrlOf(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('The credential "url" is not a valid address');
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error('The credential "url" must start with https:// or http://');
  }
  if (url.username || url.password) {
    throw new Error('The credential "url" must not have a user name or a password');
  }
  const path = url.pathname.replace(/\/+$/, "").replace(/\/api$/, "");
  return `${url.origin}${path}`;
}

/** The server address, the version, and the secrets of a credential. */
export function strapiAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): StrapiAccess {
  if (
    !credential ||
    (credential.type !== STRAPI_API_TOKEN && credential.type !== STRAPI_PASSWORD)
  ) {
    throw new Error("The node needs a Strapi credential");
  }
  const url = text(credential.data.url);
  if (!url) throw new Error('The credential has no "url"');
  const version = text(credential.data.version) === "v4" ? "v4" : "v5";
  const common = {
    baseUrl: baseUrlOf(url),
    version,
    webhookHeader: (text(credential.data.webhookHeader) ?? DEFAULT_WEBHOOK_HEADER).toLowerCase(),
    webhookSecret: text(credential.data.webhookSecret),
  } as const;
  if (credential.type === STRAPI_API_TOKEN) {
    const apiToken = text(credential.data.apiToken);
    if (!apiToken) throw new Error('The credential has no "apiToken"');
    return { kind: "apiToken", apiToken, ...common };
  }
  const identifier = text(credential.data.identifier);
  const password = text(credential.data.password);
  if (!identifier) throw new Error('The credential has no "identifier"');
  if (!password) throw new Error('The credential has no "password"');
  return { kind: "password", identifier, password, ...common };
}

/** An error that Strapi gave. `retryAfter` is in seconds. */
export class StrapiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, code?: string, retryAfter?: number) {
    super(message);
    this.name = "StrapiError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

/** Short help for the errors that people see most. */
const HINTS: Record<number, string> = {
  400: "Strapi did not accept the request. Check the fields and the query",
  401: "Strapi did not accept the token or the login",
  403: "The token or the user cannot do this. Check the permissions in the admin panel",
  404: "Strapi did not find the route or the item. Check the API ID and the ID",
  405: "The route is not on. Check the permissions and the content type",
  429: "Strapi limits the requests. Try again later",
};

type StrapiAnswer = {
  error?: { status?: unknown; name?: unknown; message?: unknown; details?: unknown };
  message?: unknown;
};

/** The error for an answer with an error status. The text never has a token. */
export function strapiErrorOf(label: string, status: number, answer: unknown) {
  const parts = [`Strapi ${label} failed (${status})`];
  let code: string | undefined;
  const body = (typeof answer === "object" && answer !== null ? answer : {}) as StrapiAnswer;
  const message = body.error?.message ?? body.message;
  if (typeof message === "string" && message) parts.push(message);
  if (typeof body.error?.name === "string") code = body.error.name;
  const details = body.error?.details;
  if (details && typeof details === "object" && Object.keys(details).length > 0) {
    parts.push(`Details ${JSON.stringify(details).slice(0, 500)}`);
  }
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (code) parts.push(`Error code ${code}`);
  return new StrapiError(parts.join(". "), status, code);
}

export type QueryValue = string | number | boolean | undefined;
export type Query = Record<string, QueryValue>;
export type FileUpload = { bytes: Uint8Array; fileName: string; mimeType: string };

export type Call = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Starts with `/`, without `/api`, for example `/articles`. */
  path: string;
  /** Flat keys, for example `filters[title][$eq]`. */
  query?: Query;
  /** A JSON body. */
  body?: unknown;
  /** A multipart body. */
  form?: { fields: Record<string, string>; file?: FileUpload };
  /**
   * `default`: the API token, or the login of a password credential. `none`: no header.
   * `user`: the JWT of a user (`userJwt`, or the login of a password credential).
   */
  auth?: "default" | "none" | "user";
  userJwt?: string;
};

/**
 * Strapi v4 has `publicationState` where Strapi v5 has `status`. Strapi v4 reads it only for a
 * GET. A write in Strapi v4 does not use it, so the node leaves it out.
 */
function versionQuery(version: StrapiVersion, method: Call["method"], query: Query): Query {
  if (version === "v5" || query.status === undefined) return query;
  const { status, ...rest } = query;
  if (method !== "GET") return rest;
  return { ...rest, publicationState: status === "draft" ? "preview" : "live" };
}

/** The address of a call. Empty values are left out. */
export function urlOf(access: Pick<StrapiAccess, "baseUrl" | "version">, call: Call): URL {
  const url = new URL(`${access.baseUrl}/api${call.path}`);
  for (const [key, value] of Object.entries(
    versionQuery(access.version, call.method, call.query ?? {}),
  )) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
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

/** One login for each run: the key is the abort signal of the run. */
const logins = new WeakMap<AbortSignal, Map<string, Promise<string>>>();

/** The JWT of a password credential. One run logs in one time. */
export function loginOf(access: StrapiAccess, options: CallOptions): Promise<string> {
  if (access.kind !== "password" || !access.identifier || !access.password) {
    return Promise.reject(new Error("A login needs a Strapi password credential"));
  }
  let cache = logins.get(options.signal);
  if (!cache) {
    cache = new Map();
    logins.set(options.signal, cache);
  }
  const key = `${access.baseUrl}\n${access.identifier}`;
  const known = cache.get(key);
  if (known) return known;
  const store = cache;
  const pending = callStrapi(
    access,
    {
      method: "POST",
      path: "/auth/local",
      auth: "none",
      body: { identifier: access.identifier, password: access.password },
    },
    options,
  ).then((answer) => {
    const jwt = (answer as { jwt?: unknown } | null)?.jwt;
    if (typeof jwt !== "string" || !jwt) throw new Error("Strapi did not give a JWT for the login");
    return jwt;
  });
  // A failed login is not kept, so a later call can try again.
  pending.catch(() => store.delete(key));
  store.set(key, pending);
  return pending;
}

async function bearerOf(
  access: StrapiAccess,
  call: Call,
  options: CallOptions,
): Promise<string | undefined> {
  if (call.auth === "none") return undefined;
  if (call.auth === "user") {
    if (call.userJwt) return call.userJwt;
    if (access.kind === "password") return await loginOf(access, options);
    throw new Error(
      'This operation needs the JWT of a user. Set "User JWT", or use a password credential',
    );
  }
  return access.kind === "apiToken" ? access.apiToken : await loginOf(access, options);
}

/**
 * One call. A 204 answer has no body, so the result is an empty object. HTTP 429 means a rate
 * limit. The result is the JSON of the answer: an object, an array, or a number.
 */
export async function callStrapi(
  access: StrapiAccess,
  call: Call,
  options: CallOptions,
): Promise<unknown> {
  const url = urlOf(access, call);
  const label = `${call.method} ${call.path.split("/").filter(Boolean).slice(0, 2).join("/")}`;
  const token = await bearerOf(access, call, options);
  const headers: Record<string, string> = { accept: "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  let body: string | FormData | undefined;
  if (call.form) {
    const form = new FormData();
    for (const [name, value] of Object.entries(call.form.fields)) form.append(name, value);
    if (call.form.file) {
      const { bytes, fileName, mimeType } = call.form.file;
      form.append("files", new Blob([new Uint8Array(bytes)], { type: mimeType }), fileName);
    }
    body = form;
  } else if (call.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(call.body);
  }
  const response = await fetch(url, {
    method: call.method,
    headers,
    body,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (response.status === 429) {
    const wait = secondsOf(response.headers.get("retry-after"));
    const note = wait === undefined ? "" : ` Try again in ${Math.ceil(wait)} seconds`;
    throw new StrapiError(
      `Strapi ${label} failed (429). ${HINTS[429]}.${note}`,
      429,
      undefined,
      wait,
    );
  }
  const raw = response.status === 204 ? "" : await response.text();
  let answer: unknown = null;
  if (raw) {
    try {
      answer = JSON.parse(raw);
    } catch {
      answer = null;
    }
  }
  if (!response.ok) throw strapiErrorOf(label, response.status, answer);
  return answer ?? {};
}

/**
 * `page` and `offset` use `pagination[...]`, as the content routes do. `top` uses the top-level
 * `start` and `limit` of `/users` and `/upload/files`, which ignore `pagination[...]`.
 */
export type Paging = "page" | "offset" | "top" | "none";

/** The items of a list answer: a bare array, or `data`. */
const itemsOf = (answer: unknown): unknown[] => {
  if (Array.isArray(answer)) return answer;
  const data = (answer as { data?: unknown } | null)?.data;
  return Array.isArray(data) ? data : [];
};

export type ListOptions = {
  paging: Paging;
  /** The items of the answer are under this key, for example `roles`. */
  pick?: string;
  /** The first item for `offset` paging. */
  start?: number;
};

/**
 * A list. `page` follows `meta.pagination.pageCount`. `offset` and `top` use `start` and `limit` and
 * stops at a short page. `none` is one call, for a route that has no paging. It gives `limit`
 * items, or all items when `limit` is null.
 */
export async function callStrapiList(
  access: StrapiAccess,
  call: Call,
  list: ListOptions,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const extract = (answer: unknown): unknown[] =>
    list.pick
      ? itemsOf({ data: (answer as Record<string, unknown> | null)?.[list.pick] })
      : itemsOf(answer);
  if (list.paging === "none") {
    return extract(await callStrapi(access, call, options)).slice(0, wanted);
  }
  const size = Math.min(PAGE_SIZE, wanted);
  const items: unknown[] = [];
  let page = 1;
  let offset = list.start ?? 0;
  let previousFirst: string | undefined;
  while (items.length < wanted) {
    const query: Query =
      list.paging === "page"
        ? { ...call.query, "pagination[page]": page, "pagination[pageSize]": size }
        : list.paging === "top"
          ? { ...call.query, start: offset, limit: size }
          : { ...call.query, "pagination[start]": offset, "pagination[limit]": size };
    const answer = await callStrapi(access, { ...call, query }, options);
    const found = extract(answer);
    if (found.length === 0) break;
    // A route that ignores the paging gives the same page again. Stop then.
    const first = JSON.stringify(found[0]);
    if (first === previousFirst) break;
    previousFirst = first;
    items.push(...found);
    if (list.paging === "page") {
      const meta = (answer as { meta?: { pagination?: { pageCount?: unknown } } } | null)?.meta;
      const pageCount = meta?.pagination?.pageCount;
      if (typeof pageCount === "number" ? page >= pageCount : found.length < size) break;
      page += 1;
    } else {
      if (found.length < size) break;
      offset += found.length;
    }
  }
  return items.slice(0, wanted);
}
