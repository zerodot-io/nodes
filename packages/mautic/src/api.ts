// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const MAUTIC_CREDENTIAL = "mautic.basic";

export type MauticAccess = {
  baseUrl: string;
  username: string;
  password: string;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type MauticRequest = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** Path after `/api`, for example `/contacts/1`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The base URL without a trailing slash. */
export function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!trimmed) throw new Error('The credential has no "baseUrl"');
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error('The credential "baseUrl" is not a valid URL');
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error('The credential "baseUrl" must use http or https');
  }
  return url.origin + url.pathname.replace(/\/+$/, "");
}

/** The access fields from a credential. */
export function mauticAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): MauticAccess {
  if (!credential || credential.type !== MAUTIC_CREDENTIAL) {
    throw new Error("The node needs a Mautic basic auth credential");
  }
  const { baseUrl, username, password } = credential.data;
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
    throw new Error('The credential has no "baseUrl"');
  }
  if (typeof username !== "string" || username.trim() === "") {
    throw new Error('The credential has no "username"');
  }
  if (typeof password !== "string" || password === "") {
    throw new Error('The credential has no "password"');
  }
  return {
    baseUrl: normalizeBaseUrl(baseUrl),
    username: username.trim(),
    password,
  };
}

/** An error from Mautic. The message never includes credentials. */
export class MauticError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "MauticError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  400: "Mautic rejected the request. Check the fields",
  401: "Mautic did not accept the credentials. Check the username and password",
  403: "Mautic denied this action. The account may lack permission",
  404: "Mautic could not find the requested resource. Check the IDs",
  429: "Mautic rate limit reached. Try again later",
};

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["message", "description", "error_description"] as const) {
    const value = stringValue(body[key]);
    if (value) return value;
  }

  const error = body.error;
  if (typeof error === "string" && error.trim() !== "") return error.trim();
  if (typeof error === "object" && error !== null) {
    const nested = stringValue((error as Record<string, unknown>).message);
    if (nested) return nested;
  }

  const errors = body.errors;
  if (Array.isArray(errors)) {
    for (const item of errors) {
      if (typeof item === "string" && item.trim() !== "") return item.trim();
      if (typeof item === "object" && item !== null) {
        const nested = stringValue((item as Record<string, unknown>).message);
        if (nested) return nested;
        const nestedError = (item as Record<string, unknown>).error;
        if (typeof nestedError === "object" && nestedError !== null) {
          const deep = stringValue((nestedError as Record<string, unknown>).message);
          if (deep) return deep;
        }
      }
    }
  }
  if (typeof errors === "object" && errors !== null && !Array.isArray(errors)) {
    for (const item of Object.values(errors as Record<string, unknown>)) {
      if (typeof item === "string" && item.trim() !== "") return item.trim();
      if (Array.isArray(item)) {
        for (const inner of item) {
          const nested = stringValue(inner);
          if (nested) return nested;
        }
      }
    }
  }

  return undefined;
}

/** The error for an answer with an error status. */
export function mauticErrorOf(label: string, status: number, answer: unknown): MauticError {
  const parts = [`Mautic ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new MauticError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  baseUrl: string,
  path: string,
  query: MauticRequest["query"] = {},
): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${baseUrl}/api${normalized}`);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** The Basic auth header value. */
export function basicAuth(username: string, password: string): string {
  return `Basic ${Buffer.from(`${username}:${password}`, "utf8").toString("base64")}`;
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callMautic(
  access: MauticAccess,
  request: MauticRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
    method: request.method,
    headers: {
      authorization: basicAuth(access.username, access.password),
      accept: "application/json",
      "user-agent": "zerodot",
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const text = await response.text();
  let answer: unknown = null;
  if (text !== "") {
    try {
      answer = JSON.parse(text);
    } catch {
      answer = null;
    }
  }

  if (!response.ok) {
    throw mauticErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}

/** Items from a list response. Handles keyed object maps and arrays. */
export function extractItems(answer: Record<string, unknown> | null, key: string): unknown[] {
  if (!answer) return [];
  const value = answer[key];
  if (Array.isArray(value)) return value;
  if (typeof value === "object" && value !== null) {
    return Object.values(value as Record<string, unknown>);
  }
  return [];
}

/** The total count from a list response, or the item count when missing. */
export function extractTotal(answer: Record<string, unknown> | null, items: unknown[]): number {
  const raw = answer?.total;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim() !== "") {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return items.length;
}
