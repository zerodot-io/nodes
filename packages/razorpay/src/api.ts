// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const RAZORPAY_CREDENTIAL = "razorpay.apiKey";
export const RAZORPAY_BASE = "https://api.razorpay.com/v1";

export type RazorpayAccess = { keyId: string; keySecret: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type RazorpayRequest = {
  method: "GET" | "POST";
  /** Path after the host, for example `/payments`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The key pair from a credential. */
export function razorpayAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): RazorpayAccess {
  if (!credential || credential.type !== RAZORPAY_CREDENTIAL) {
    throw new Error("The node needs a Razorpay API key credential");
  }
  const { keyId, keySecret } = credential.data;
  if (typeof keyId !== "string" || keyId.trim() === "") {
    throw new Error('The credential has no "keyId"');
  }
  if (typeof keySecret !== "string" || keySecret.trim() === "") {
    throw new Error('The credential has no "keySecret"');
  }
  return { keyId: keyId.trim(), keySecret: keySecret.trim() };
}

/** An error from Razorpay. The message never includes the key secret. */
export class RazorpayError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "RazorpayError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  400: "Razorpay rejected the request. Check the fields",
  401: "Razorpay did not accept the API key. Check the key ID and secret",
  403: "Razorpay denied this action. The API key may lack access",
  404: "Razorpay could not find the requested resource. Check the IDs",
  429: "Razorpay rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  const error = body.error;
  if (typeof error === "object" && error !== null) {
    const err = error as Record<string, unknown>;
    for (const key of ["description", "reason", "field", "code"] as const) {
      const value = err[key];
      if (typeof value === "string" && value.trim() !== "") return value.trim();
    }
  }
  for (const key of ["message", "description", "error"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

function retryAfterOf(headers: Headers): string | undefined {
  const value = headers.get("retry-after");
  if (!value || value.trim() === "") return undefined;
  return value.trim();
}

/** The error for an answer with an error status. */
export function razorpayErrorOf(
  label: string,
  status: number,
  answer: unknown,
  headers?: Headers,
): RazorpayError {
  const parts = [`Razorpay ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (status === 429 && headers) {
    const retryAfter = retryAfterOf(headers);
    if (retryAfter) parts.push(`Retry after ${retryAfter} seconds`);
  }
  return new RazorpayError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: RazorpayRequest["query"] = {}): string {
  const base = RAZORPAY_BASE.endsWith("/") ? RAZORPAY_BASE : `${RAZORPAY_BASE}/`;
  const url = new URL(path.replace(/^\/+/, ""), base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callRazorpay(
  access: RazorpayAccess,
  request: RazorpayRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const auth = Buffer.from(`${access.keyId}:${access.keySecret}`).toString("base64");
  const response = await fetch(buildUrl(request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Basic ${auth}`,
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
    throw razorpayErrorOf(
      `${request.method} ${request.path}`,
      response.status,
      answer,
      response.headers,
    );
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
