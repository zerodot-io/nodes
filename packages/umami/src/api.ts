// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const UMAMI_CREDENTIAL = "umami.account";
export const UMAMI_CLOUD_API = "https://api.umami.is/v1";
export const UMAMI_CLOUD_GATEWAY = "https://gateway.umami.is/api";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;

export type UmamiAccess =
  | { mode: "cloud"; apiKey: string }
  | {
      mode: "selfHosted";
      /** The root address of the Umami server, without `/api`. */
      baseUrl: string;
      apiKey?: string;
      username?: string;
      password?: string;
    };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The settings of a credential. */
export function umamiAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): UmamiAccess {
  if (!credential || credential.type !== UMAMI_CREDENTIAL) {
    throw new Error("The node needs an Umami credential");
  }
  const { data } = credential;
  const apiKey = text(data.apiKey);
  if (data.mode !== "selfHosted") {
    if (!apiKey) throw new Error('The credential has no "apiKey"');
    return { mode: "cloud", apiKey };
  }
  const url = text(data.baseUrl);
  if (!url) throw new Error('The credential has no "baseUrl"');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('"baseUrl" is not a valid address');
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error('"baseUrl" must start with http:// or https://');
  }
  const baseUrl = url.replace(/\/+$/, "").replace(/\/api$/, "");
  const username = text(data.username);
  const password = typeof data.password === "string" ? data.password : undefined;
  if (!apiKey && !(username && password)) {
    throw new Error('The credential needs an "apiKey", or a "username" and a "password"');
  }
  return { mode: "selfHosted", baseUrl, apiKey, username, password };
}

/** An error that Umami gave. `code` is the Umami error code, such as `unauthorized`. */
export class UmamiError extends Error {
  readonly code: string | undefined;
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, code?: string, retryAfter?: number) {
    super(message);
    this.name = "UmamiError";
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/** Short help for the errors that people see most. */
const HINTS: Record<number, string> = {
  401: "Umami did not accept the credential. Check the API key, or the user name and password",
  403: "The credential cannot do this action",
  404: "Umami did not find the resource. Check the ID",
  429: "Umami limits the requests. Try again later",
};

type UmamiAnswer = { error?: unknown; message?: unknown } | null;

/** The error for an answer with an error status. The text never has the key. */
export function umamiErrorOf(label: string, status: number, answer: unknown): UmamiError {
  const body = typeof answer === "object" && answer !== null ? (answer as UmamiAnswer) : null;
  const error = body?.error;
  let message: string | undefined;
  let code: string | undefined;
  if (typeof error === "string") message = error;
  else if (typeof error === "object" && error !== null) {
    const fields = error as { message?: unknown; code?: unknown };
    if (typeof fields.message === "string") message = fields.message;
    if (typeof fields.code === "string") code = fields.code;
  }
  if (!message && typeof body?.message === "string") message = body.message;
  const parts = [`Umami ${label} failed (${status})`];
  if (message) parts.push(message);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (code) parts.push(`Error code ${code}`);
  return new UmamiError(parts.join(". "), status, code);
}

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

export type Call = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** The path after the API base address, such as `/websites/abc`. */
  path: string;
  /** The query of the address. Empty values are left out. */
  query?: Record<string, unknown>;
  /** A JSON body. */
  body?: unknown;
  /** A send call. It goes to the send address, needs no credential, and has a user agent. */
  send?: { userAgent: string };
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

/** Tokens of self-hosted logins. A key is the server and the user name. */
const tokens = new Map<string, string>();

/** Clears the saved tokens. */
export const forgetTokens = (): void => tokens.clear();

async function login(
  access: Extract<UmamiAccess, { mode: "selfHosted" }>,
  options: CallOptions,
): Promise<string> {
  const key = `${access.baseUrl}|${access.username}`;
  const saved = tokens.get(key);
  if (saved) return saved;
  const response = await fetch(`${access.baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ username: access.username, password: access.password }),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) throw umamiErrorOf("POST /auth/login", response.status, answer);
  const result = (answer ?? {}) as { token?: unknown; requiresTwoFactor?: unknown };
  if (result.requiresTwoFactor) {
    throw new Error("The user has two-factor sign-in. Use an API key in the credential");
  }
  if (typeof result.token !== "string" || result.token === "") {
    throw new Error("Umami gave no token at login");
  }
  tokens.set(key, result.token);
  return result.token;
}

async function authHeaders(access: UmamiAccess, options: CallOptions) {
  if (access.mode === "cloud") return { "x-umami-api-key": access.apiKey };
  if (access.apiKey) return { authorization: `Bearer ${access.apiKey}` };
  return { authorization: `Bearer ${await login(access, options)}` };
}

const baseOf = (access: UmamiAccess, send: boolean): string => {
  if (access.mode === "cloud") return send ? UMAMI_CLOUD_GATEWAY : UMAMI_CLOUD_API;
  return `${access.baseUrl}/api`;
};

/** One call with a JSON body. HTTP 429 means a rate limit. */
export async function callUmami(
  access: UmamiAccess,
  call: Call,
  options: CallOptions,
  retried = false,
): Promise<unknown> {
  const url = new URL(`${baseOf(access, call.send !== undefined)}${call.path}`);
  for (const [key, value] of searchOf(call.query)) url.searchParams.append(key, value);
  const label = `${call.method} ${call.path.split("/").slice(0, 3).join("/")}`;
  const hasBody = call.body !== undefined && call.method !== "GET" && call.method !== "DELETE";
  const response = await fetch(url, {
    method: call.method,
    headers: {
      accept: "application/json",
      ...(call.send ? { "user-agent": call.send.userAgent } : await authHeaders(access, options)),
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    body: hasBody ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (response.status === 429) {
    const retryAfter = retryAfterOf(response.headers.get("retry-after"));
    const wait = retryAfter === undefined ? "" : ` Try again in ${retryAfter} seconds`;
    throw new UmamiError(
      `Umami ${label} failed (429). ${HINTS[429]}.${wait}`,
      429,
      "rate_limited",
      retryAfter,
    );
  }
  if (
    response.status === 401 &&
    !retried &&
    !call.send &&
    access.mode === "selfHosted" &&
    !access.apiKey
  ) {
    // The saved token can be too old. Log in again one time.
    tokens.delete(`${access.baseUrl}|${access.username}`);
    return callUmami(access, call, options, true);
  }
  if (response.status === 204) return {};
  const raw = await response.text();
  let answer: unknown = null;
  if (raw !== "") {
    try {
      answer = JSON.parse(raw);
    } catch {
      answer = raw;
    }
  }
  if (!response.ok) throw umamiErrorOf(label, response.status, answer);
  return answer ?? {};
}

/** The items of a list answer: an array, or an object with a `data` array. */
export function itemsOf(answer: unknown): unknown[] | undefined {
  if (Array.isArray(answer)) return answer;
  if (typeof answer === "object" && answer !== null) {
    const found = (answer as { data?: unknown }).data;
    if (Array.isArray(found)) return found;
  }
  return undefined;
}

/** A list with pages (`page` and `pageSize`). Collects `limit` items, or all when `limit` is null. */
export async function callUmamiList(
  access: UmamiAccess,
  call: Call,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const pageSize = Math.min(100, wanted);
  const items: unknown[] = [];
  for (let page = 1; items.length < wanted; page++) {
    const answer = await callUmami(
      access,
      { ...call, query: { ...call.query, page, pageSize } },
      options,
    );
    const found = itemsOf(answer) ?? [];
    items.push(...found);
    const count = (answer as { count?: unknown } | null)?.count;
    if (found.length < pageSize) break;
    if (typeof count === "number" && items.length >= count) break;
  }
  return items.slice(0, wanted);
}
