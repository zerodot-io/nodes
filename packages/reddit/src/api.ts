// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const REDDIT_CREDENTIAL = "reddit.accessToken";
export const REDDIT_BASE = "https://oauth.reddit.com";
export const REDDIT_USER_AGENT = "zerodot:nodes:1.0.0 (by /u/zerodot)";

export type RedditAccess = { accessToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type RedditRequest = {
  method: "GET" | "POST";
  /** Path after the host, for example `/api/v1/me`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  form?: Record<string, string | undefined>;
};

/** The access token from a credential. */
export function redditAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): RedditAccess {
  if (!credential || credential.type !== REDDIT_CREDENTIAL) {
    throw new Error("The node needs a Reddit access token credential");
  }
  const { accessToken } = credential.data;
  if (typeof accessToken !== "string" || accessToken.trim() === "") {
    throw new Error('The credential has no "accessToken"');
  }
  return { accessToken: accessToken.trim() };
}

/** An error from Reddit. The message never includes the access token. */
export class RedditError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "RedditError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Reddit did not accept the access token. Check the OAuth token and its scopes",
  403: "Reddit denied this action. The access token may lack the required scope or permission",
  429: "Reddit rate limit reached. Try again later",
};

type RedditErrorItem = { message?: unknown; detail?: unknown; error?: unknown };

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  if (Array.isArray(body.errors)) {
    const parts = body.errors
      .map((item) => {
        if (Array.isArray(item)) {
          const text = item
            .filter((part): part is string => typeof part === "string" && part.trim() !== "")
            .join(": ");
          return text || undefined;
        }
        if (typeof item !== "object" || item === null) return undefined;
        const err = item as RedditErrorItem;
        const message =
          typeof err.message === "string"
            ? err.message
            : typeof err.detail === "string"
              ? err.detail
              : typeof err.error === "string"
                ? err.error
                : undefined;
        return message?.trim() || undefined;
      })
      .filter((part): part is string => Boolean(part));
    if (parts.length > 0) return parts.join("; ");
  }

  for (const key of ["message", "detail", "error", "explanation"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }

  const json = body.json;
  if (typeof json === "object" && json !== null) {
    const nested = detailOf(json);
    if (nested) return nested;
  }
  return undefined;
}

/** True when the answer has a `json.errors` list that is not empty. */
function hasJsonErrors(answer: unknown): boolean {
  const errors = (answer as { json?: { errors?: unknown } } | null)?.json?.errors;
  return Array.isArray(errors) && errors.length > 0;
}

/** The error for a failed answer. */
export function redditErrorOf(label: string, status: number, answer: unknown): RedditError {
  const parts = [`Reddit ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new RedditError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: RedditRequest["query"] = {}): string {
  const url = new URL(path, REDDIT_BASE);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callReddit(
  access: RedditAccess,
  request: RedditRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasForm = request.form !== undefined;
  const response = await fetch(buildUrl(request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.accessToken}`,
      accept: "application/json",
      "user-agent": REDDIT_USER_AGENT,
      ...(hasForm ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    ...(hasForm
      ? {
          body: new URLSearchParams(
            Object.entries(request.form ?? {}).flatMap(([key, value]) =>
              value === undefined ? [] : [[key, value]],
            ),
          ),
        }
      : {}),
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

  // With `api_type=json`, Reddit can answer 200 and list the failures in `json.errors`.
  if (!response.ok || hasJsonErrors(answer)) {
    throw redditErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
