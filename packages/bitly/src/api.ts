// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const BITLY_CREDENTIAL = "bitly.accessToken";
export const BITLY_BASE = "https://api-ssl.bitly.com";

export type BitlyAccess = { accessToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type BitlyRequest = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** Path after the host, for example `/v4/user`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The access token from a credential. */
export function bitlyAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): BitlyAccess {
  if (!credential || credential.type !== BITLY_CREDENTIAL) {
    throw new Error("The node needs a Bitly access token credential");
  }
  const { accessToken } = credential.data;
  if (typeof accessToken !== "string" || accessToken.trim() === "") {
    throw new Error('The credential has no "accessToken"');
  }
  return { accessToken: accessToken.trim() };
}

/** An error from Bitly. The message never includes the access token. */
export class BitlyError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "BitlyError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Bitly did not accept the access token. Check the token in Bitly",
  403: "Bitly denied this action. The access token may lack access to this resource",
  404: "Bitly could not find the requested resource. Check the IDs",
  429: "Bitly rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["message", "description", "error"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function bitlyErrorOf(label: string, status: number, answer: unknown): BitlyError {
  const parts = [`Bitly ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new BitlyError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: BitlyRequest["query"] = {}): string {
  const url = new URL(path, BITLY_BASE);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callBitly(
  access: BitlyAccess,
  request: BitlyRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.accessToken}`,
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
    throw bitlyErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
