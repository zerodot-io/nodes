// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const DISCOURSE_CREDENTIAL = "discourse.apiKey";

export type DiscourseAccess = { baseUrl: string; apiKey: string; apiUsername: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type DiscourseRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Path after the site root, for example `/latest.json`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error('The credential "baseUrl" must be a valid URL');
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error('The credential "baseUrl" must use http or https');
  }
  return url.origin + url.pathname.replace(/\/+$/, "");
}

/** The API access values from a credential. */
export function discourseAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): DiscourseAccess {
  if (!credential || credential.type !== DISCOURSE_CREDENTIAL) {
    throw new Error("The node needs a Discourse API key credential");
  }
  const { baseUrl, apiKey, apiUsername } = credential.data;
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
    throw new Error('The credential has no "baseUrl"');
  }
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  if (typeof apiUsername !== "string" || apiUsername.trim() === "") {
    throw new Error('The credential has no "apiUsername"');
  }
  return {
    baseUrl: normalizeBaseUrl(baseUrl),
    apiKey: apiKey.trim(),
    apiUsername: apiUsername.trim(),
  };
}

/** An error from Discourse. The message never includes the API key. */
export class DiscourseError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "DiscourseError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Discourse did not accept the API key or username. Check the credential",
  403: "Discourse denied this action. The API key may lack access or the user may not have permission",
  404: "Discourse could not find the requested resource. Check the IDs or username",
  429: "Discourse rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  const errors = body.errors;
  if (Array.isArray(errors)) {
    const parts = errors.filter(
      (value): value is string => typeof value === "string" && value.trim() !== "",
    );
    if (parts.length > 0) return parts.join("; ");
  }

  for (const key of ["error", "message", "error_type"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function discourseErrorOf(label: string, status: number, answer: unknown): DiscourseError {
  const parts = [`Discourse ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new DiscourseError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  baseUrl: string,
  path: string,
  query: DiscourseRequest["query"] = {},
): string {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const url = new URL(path.replace(/^\/+/, ""), base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callDiscourse(
  access: DiscourseAccess,
  request: DiscourseRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
    method: request.method,
    headers: {
      "Api-Key": access.apiKey,
      "Api-Username": access.apiUsername,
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
    throw discourseErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
