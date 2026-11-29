// SPDX-License-Identifier: AGPL-3.0-only
import { createHmac } from "node:crypto";
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const GHOST_ADMIN_CREDENTIAL = "ghost.adminApi";
export const GHOST_CONTENT_CREDENTIAL = "ghost.contentApi";
export const DEFAULT_API_VERSION = "v5.0";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** The most items that Ghost gives in one page. */
const PAGE_SIZE = 100;
/** A token is valid for 5 minutes. This is the longest time that Ghost accepts. */
export const TOKEN_SECONDS = 300;

export type GhostAccess =
  | {
      kind: "admin";
      url: string;
      apiKey: string;
      version: string;
      webhookSecret?: string;
    }
  | { kind: "content"; url: string; key: string; version: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The address of the site without a slash at the end. Only http and https are valid. */
export function siteUrlOf(value: unknown): string {
  const raw = text(value);
  if (!raw) throw new Error('The credential has no "url"');
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('The "url" of the credential is not a valid address');
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error('The "url" of the credential must start with https:// or http://');
  }
  const path = parsed.pathname.replace(/\/+$/, "").replace(/\/ghost(\/api\/(admin|content))?$/, "");
  return `${parsed.origin}${path}`;
}

/** The access data of a credential. `kind` says which API the node calls. */
export function ghostAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
  kind: "admin" | "content",
): GhostAccess {
  const wanted = kind === "admin" ? GHOST_ADMIN_CREDENTIAL : GHOST_CONTENT_CREDENTIAL;
  if (!credential || credential.type !== wanted) {
    throw new Error(
      `The node needs a Ghost ${kind === "admin" ? "Admin API" : "Content API"} credential`,
    );
  }
  const url = siteUrlOf(credential.data.url);
  if (kind === "content") {
    const key = text(credential.data.key);
    if (!key) throw new Error('The credential has no "key"');
    return { kind, url, key, version: text(credential.data.apiVersion) ?? DEFAULT_API_VERSION };
  }
  const apiKey = text(credential.data.apiKey);
  if (!apiKey) throw new Error('The credential has no "apiKey"');
  return {
    kind,
    url,
    apiKey,
    version: text(credential.data.apiVersion) ?? DEFAULT_API_VERSION,
    webhookSecret: text(credential.data.webhookSecret),
  };
}

const base64url = (value: string | Buffer): string => Buffer.from(value).toString("base64url");

/**
 * The token for the Admin API. The key has the form `id:secret`. The secret is hex text.
 * The token is a JWT (HS256) with `kid` = the ID, `aud` = "/admin/", and a life of 5 minutes.
 * `now` is in milliseconds.
 */
export function adminToken(apiKey: string, now: number = Date.now()): string {
  const [id, secret, ...rest] = apiKey.split(":");
  if (!id || !secret || rest.length > 0 || !/^([0-9a-fA-F]{2})+$/.test(secret)) {
    throw new Error('The Admin API key must have the form "id:secret". The secret is hex text');
  }
  const issued = Math.floor(now / 1000);
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT", kid: id }));
  const payload = base64url(
    JSON.stringify({ iat: issued, exp: issued + TOKEN_SECONDS, aud: "/admin/" }),
  );
  const signature = createHmac("sha256", Buffer.from(secret, "hex"))
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${signature}`;
}

/** An error that Ghost gave. */
export class GhostError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "GhostError";
    this.status = status;
    this.code = code;
  }
}

/** Short help for the errors that people see most. */
const HINTS: Record<number, string> = {
  401: "Ghost did not accept the API key. Check the key and the site address",
  403: "The key cannot do this. Check the role of the integration and the plan",
  404: "Ghost did not find the resource. Check the IDs and the site address",
  409: "The item changed since it was read. Get it again and try again",
  422: "Ghost did not accept the data. Check the fields",
  429: "Ghost limits the requests. Try again later",
};

type ErrorDetail = { message?: unknown; context?: unknown; code?: unknown };
type GhostAnswer = Record<string, unknown> & { errors?: ErrorDetail[] };

/** The error for an answer with an error status. The text never has the key. */
export function ghostErrorOf(label: string, status: number, answer: GhostAnswer | null) {
  const parts = [`Ghost ${label} failed (${status})`];
  let code: string | undefined;
  const details = Array.isArray(answer?.errors) ? answer.errors : [];
  for (const detail of details) {
    if (typeof detail.message === "string" && detail.message) parts.push(detail.message);
    if (typeof detail.context === "string" && detail.context) parts.push(detail.context);
    if (code === undefined && typeof detail.code === "string") code = detail.code;
  }
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (code) parts.push(`Error code ${code}`);
  return new GhostError(parts.join(". "), status, code);
}

export type QueryValue = string | number | boolean | readonly string[] | undefined;
export type Query = Record<string, QueryValue>;

/** A file for a multipart call. */
export type Multipart = {
  fields: Record<string, string>;
  file: { name: string; mimeType: string; bytes: Uint8Array };
};

export type Call = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Starts with `/` and ends with `/`, for example `/posts/`. */
  path: string;
  query?: Query;
  body?: Record<string, unknown>;
  multipart?: Multipart;
};

/** The address of a call. An array has commas between. Empty values are left out. */
export function urlOf(access: GhostAccess, call: Call): URL {
  const api = access.kind === "admin" ? "admin" : "content";
  const url = new URL(`${access.url}/ghost/api/${api}${call.path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    if (typeof value === "object") {
      if (value.length > 0) url.searchParams.set(key, value.join(","));
    } else {
      url.searchParams.set(key, String(value));
    }
  }
  if (access.kind === "content") url.searchParams.set("key", access.key);
  return url;
}

/** One call. A 204 answer has no body. */
export async function callGhost(
  access: GhostAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const url = urlOf(access, call);
  const label = `${call.method} ${call.path.split("/").filter(Boolean).slice(0, 2).join("/")}`;
  const headers: Record<string, string> = { accept: "application/json" };
  headers["accept-version"] = access.version;
  if (access.kind === "admin") headers.authorization = `Ghost ${adminToken(access.apiKey)}`;
  let body: string | FormData | undefined;
  if (call.multipart) {
    const form = new FormData();
    form.set(
      "file",
      new Blob([Buffer.from(call.multipart.file.bytes)], { type: call.multipart.file.mimeType }),
      call.multipart.file.name,
    );
    for (const [name, value] of Object.entries(call.multipart.fields)) {
      if (value !== "") form.set(name, value);
    }
    body = form;
  } else if (call.body) {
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
  if (response.status === 204) return {};
  const answer = (await response.json().catch(() => null)) as GhostAnswer | null;
  if (!response.ok) throw ghostErrorOf(label, response.status, answer);
  return answer ?? {};
}

/**
 * A list. Ghost puts the items under the name of the resource, for example `posts`, and gives
 * `meta.pagination.next` (the next page number, or null). This follows the pages until it has
 * `limit` items, or all items when `limit` is null.
 */
export async function callGhostList(
  access: GhostAccess,
  call: Call,
  key: string,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const size = Math.min(PAGE_SIZE, wanted);
  const items: unknown[] = [];
  let page = 1;
  while (items.length < wanted) {
    const answer: Record<string, unknown> = await callGhost(
      access,
      { ...call, query: { ...call.query, limit: size, page } },
      options,
    );
    const found = answer[key];
    if (!Array.isArray(found) || found.length === 0) break;
    items.push(...found);
    const meta = answer.meta as { pagination?: { next?: unknown } } | undefined;
    const next = meta?.pagination?.next;
    if (typeof next !== "number") break;
    page = next;
  }
  return items.slice(0, wanted);
}
