// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const MEDIUM_CREDENTIAL = "medium.accessToken";
export const MEDIUM_BASE = "https://api.medium.com";

export type MediumAccess = { accessToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type MediumRequest = {
  method: "GET" | "POST";
  /** Path after the host, for example `/v1/me`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The access token from a credential. */
export function mediumAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): MediumAccess {
  if (!credential || credential.type !== MEDIUM_CREDENTIAL) {
    throw new Error("The node needs a Medium integration token credential");
  }
  const { accessToken } = credential.data;
  if (typeof accessToken !== "string" || accessToken.trim() === "") {
    throw new Error('The credential has no "accessToken"');
  }
  return { accessToken: accessToken.trim() };
}

/** An error from Medium. The message never includes the access token. */
export class MediumError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "MediumError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  400: "Check the request fields",
  401: "Medium did not accept the integration token. Check the token in Medium settings",
  403: "Medium denied this action. The token may lack access to this resource",
  404: "Medium could not find the requested resource. Check the IDs",
  429: "Medium rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  const errors = body.errors;
  if (Array.isArray(errors)) {
    const first = errors[0];
    if (typeof first === "object" && first !== null) {
      const message = (first as Record<string, unknown>).message;
      if (typeof message === "string" && message.trim() !== "") return message.trim();
    }
  }

  for (const key of ["message", "error", "detail"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function mediumErrorOf(label: string, status: number, answer: unknown): MediumError {
  const parts = [`Medium ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new MediumError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: MediumRequest["query"] = {}): string {
  const url = new URL(path, MEDIUM_BASE);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callMedium(
  access: MediumAccess,
  request: MediumRequest,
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
    throw mediumErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
