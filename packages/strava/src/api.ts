// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const STRAVA_CREDENTIAL = "strava.accessToken";
export const STRAVA_BASE = "https://www.strava.com/api/v3";

export type StravaAccess = { accessToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type StravaRequest = {
  method: "GET" | "POST";
  /** Path after the host, for example `/athlete`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The access token from a credential. */
export function stravaAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): StravaAccess {
  if (!credential || credential.type !== STRAVA_CREDENTIAL) {
    throw new Error("The node needs a Strava access token credential");
  }
  const { accessToken } = credential.data;
  if (typeof accessToken !== "string" || accessToken.trim() === "") {
    throw new Error('The credential has no "accessToken"');
  }
  return { accessToken: accessToken.trim() };
}

/** An error from Strava. The message never includes the access token. */
export class StravaError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "StravaError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Strava did not accept the access token. Check the token in your Strava app settings",
  403: "Strava denied this action. The access token may lack the required scope",
  404: "Strava could not find the requested resource",
  429: "Strava rate limit reached. Try again later",
};

type StravaErrorItem = { resource?: unknown; field?: unknown; code?: unknown };

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  if (Array.isArray(body.errors)) {
    const parts = body.errors
      .map((item) => {
        if (typeof item !== "object" || item === null) return undefined;
        const err = item as StravaErrorItem;
        const fields = [err.resource, err.field, err.code]
          .filter((value): value is string => typeof value === "string" && value.trim() !== "")
          .map((value) => value.trim());
        return fields.length > 0 ? fields.join(" ") : undefined;
      })
      .filter((part): part is string => Boolean(part));
    if (parts.length > 0) return parts.join("; ");
  }

  for (const key of ["message", "error", "detail"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function stravaErrorOf(label: string, status: number, answer: unknown): StravaError {
  const parts = [`Strava ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new StravaError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: StravaRequest["query"] = {}): string {
  const base = STRAVA_BASE.endsWith("/") ? STRAVA_BASE : `${STRAVA_BASE}/`;
  const url = new URL(path.replace(/^\//, ""), base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callStrava(
  access: StravaAccess,
  request: StravaRequest,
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
    throw stravaErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
