// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const LINKEDIN_CREDENTIAL = "linkedin.accessToken";
export const LINKEDIN_BASE = "https://api.linkedin.com";

export type LinkedInAccess = { accessToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type LinkedInRequest = {
  method: "GET" | "POST" | "DELETE";
  /** Path after the host, for example `/v2/userinfo`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The access token from a credential. */
export function linkedinAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): LinkedInAccess {
  if (!credential || credential.type !== LINKEDIN_CREDENTIAL) {
    throw new Error("The node needs a LinkedIn access token credential");
  }
  const { accessToken } = credential.data;
  if (typeof accessToken !== "string" || accessToken.trim() === "") {
    throw new Error('The credential has no "accessToken"');
  }
  return { accessToken: accessToken.trim() };
}

/** An error from LinkedIn. The message never includes the access token. */
export class LinkedInError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "LinkedInError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "LinkedIn did not accept the access token. Check the token in the LinkedIn Developer Portal",
  403: "LinkedIn denied this action. The access token may lack the required scopes or permissions",
  429: "LinkedIn rate limit reached. Try again later",
};

type LinkedInErrorItem = { message?: unknown; detail?: unknown; title?: unknown };

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  if (Array.isArray(body.errors)) {
    const parts = body.errors
      .map((item) => {
        if (typeof item !== "object" || item === null) return undefined;
        const err = item as LinkedInErrorItem;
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

  for (const key of ["message", "detail", "title", "error", "error_description"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function linkedinErrorOf(label: string, status: number, answer: unknown): LinkedInError {
  const parts = [`LinkedIn ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new LinkedInError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: LinkedInRequest["query"] = {}): string {
  const url = new URL(path, LINKEDIN_BASE);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callLinkedIn(
  access: LinkedInAccess,
  request: LinkedInRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.accessToken}`,
      accept: "application/json",
      "user-agent": "zerodot",
      "x-restli-protocol-version": "2.0.0",
      "linkedin-version": "202601",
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
    throw linkedinErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
