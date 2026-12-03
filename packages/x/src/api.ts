// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const X_CREDENTIAL = "x.bearerToken";
export const X_BASE = "https://api.x.com";

export type XAccess = { bearerToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type XRequest = {
  method: "GET" | "POST" | "DELETE";
  /** Path after the host, for example `/2/tweets`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The bearer token from a credential. */
export function xAccess(credential: Pick<ResolvedCredential, "type" | "data"> | null): XAccess {
  if (!credential || credential.type !== X_CREDENTIAL) {
    throw new Error("The node needs an X bearer token credential");
  }
  const { bearerToken } = credential.data;
  if (typeof bearerToken !== "string" || bearerToken.trim() === "") {
    throw new Error('The credential has no "bearerToken"');
  }
  return { bearerToken: bearerToken.trim() };
}

/** An error from X. The message never includes the bearer token. */
export class XError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "XError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "X did not accept the bearer token. Check the token in the X Developer Portal",
  403: "X denied this action. The bearer token may lack access, or the endpoint may require a user-context token",
  429: "X rate limit reached. Try again later",
};

type XErrorItem = { message?: unknown; detail?: unknown; title?: unknown };

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  if (Array.isArray(body.errors)) {
    const parts = body.errors
      .map((item) => {
        if (typeof item !== "object" || item === null) return undefined;
        const err = item as XErrorItem;
        const message =
          typeof err.message === "string"
            ? err.message
            : typeof err.detail === "string"
              ? err.detail
              : typeof err.title === "string"
                ? err.title
                : undefined;
        return message?.trim() || undefined;
      })
      .filter((part): part is string => Boolean(part));
    if (parts.length > 0) return parts.join("; ");
  }

  for (const key of ["detail", "title", "error", "error_description"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function xErrorOf(label: string, status: number, answer: unknown): XError {
  const parts = [`X ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new XError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: XRequest["query"] = {}): string {
  const url = new URL(path, X_BASE);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callX(
  access: XAccess,
  request: XRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.bearerToken}`,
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
    throw xErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
