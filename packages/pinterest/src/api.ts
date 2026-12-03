// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const PINTEREST_CREDENTIAL = "pinterest.accessToken";
export const PINTEREST_BASE = "https://api.pinterest.com/v5";

export type PinterestAccess = { accessToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type PinterestRequest = {
  method: "GET" | "POST" | "DELETE";
  /** Path after the host, for example `/pins`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The access token from a credential. */
export function pinterestAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): PinterestAccess {
  if (!credential || credential.type !== PINTEREST_CREDENTIAL) {
    throw new Error("The node needs a Pinterest access token credential");
  }
  const { accessToken } = credential.data;
  if (typeof accessToken !== "string" || accessToken.trim() === "") {
    throw new Error('The credential has no "accessToken"');
  }
  return { accessToken: accessToken.trim() };
}

/** An error from Pinterest. The message never includes the access token. */
export class PinterestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "PinterestError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Pinterest did not accept the access token. Check the token in the Pinterest Developer Portal",
  403: "Pinterest denied this action. The access token may lack the required scopes",
  404: "Pinterest could not find the requested resource. Check the ID",
  429: "Pinterest rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  if (typeof body.message === "string" && body.message.trim() !== "") return body.message.trim();

  if (typeof body.code === "number" && typeof body.message === "string") {
    return body.message.trim() || undefined;
  }

  for (const key of ["error", "error_description", "detail"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function pinterestErrorOf(label: string, status: number, answer: unknown): PinterestError {
  const parts = [`Pinterest ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new PinterestError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: PinterestRequest["query"] = {}): string {
  const url = new URL(PINTEREST_BASE + path);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callPinterest(
  access: PinterestAccess,
  request: PinterestRequest,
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
    throw pinterestErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
