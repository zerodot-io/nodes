// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const INTERCOM_CREDENTIAL = "intercom.api";
export const INTERCOM_VERSION = "2.14";

export const REGIONS = ["us", "eu", "au"] as const;
export type Region = (typeof REGIONS)[number];

export const BASE_URLS: Record<Region, string> = {
  us: "https://api.intercom.io",
  eu: "https://api.eu.intercom.io",
  au: "https://api.au.intercom.io",
};

export type IntercomAccess = { accessToken: string; baseUrl: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type IntercomRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Path after the host, for example `/contacts`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The base URL for a region. */
export function baseUrlForRegion(raw: unknown): string {
  const region = text(raw) ?? "us";
  if (region === "us" || region === "eu" || region === "au") {
    return BASE_URLS[region];
  }
  throw new Error('"region" must be us, eu, or au');
}

/** The access token and base URL from a credential. */
export function intercomAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): IntercomAccess {
  if (!credential || credential.type !== INTERCOM_CREDENTIAL) {
    throw new Error("The node needs an Intercom credential");
  }
  const accessToken = text(credential.data.accessToken);
  if (!accessToken) throw new Error('The credential has no "accessToken"');
  const baseUrl = baseUrlForRegion(credential.data.region);
  return { accessToken, baseUrl };
}

/** An error from Intercom. The message never includes the access token. */
export class IntercomError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "IntercomError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Intercom did not accept the access token. Check the token",
  403: "Intercom denied this action. The access token may lack permission",
  404: "Intercom could not find the requested resource. Check the IDs",
  429: "Intercom rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  const errors = body.errors;
  if (Array.isArray(errors)) {
    const parts = errors
      .map((entry) => {
        if (typeof entry !== "object" || entry === null) return undefined;
        const err = entry as Record<string, unknown>;
        const message = text(err.message);
        const code = text(err.code);
        const field = text(err.field);
        const detail = message ?? code;
        if (!detail) return undefined;
        return field ? `${detail} (${field})` : detail;
      })
      .filter((value): value is string => value !== undefined);
    if (parts.length > 0) return parts.join("; ");
  }
  for (const key of ["message", "error"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function intercomErrorOf(label: string, status: number, answer: unknown): IntercomError {
  const parts = [`Intercom ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new IntercomError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  baseUrl: string,
  path: string,
  query: IntercomRequest["query"] = {},
): string {
  const url = new URL(path, baseUrl);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function readBody(response: Response): Promise<unknown> {
  const body = await response.text();
  if (body === "") return null;
  try {
    return JSON.parse(body);
  } catch {
    if (response.ok) {
      throw new IntercomError(`Intercom ${response.status} answer is not JSON`, response.status);
    }
    return null;
  }
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callIntercom(
  access: IntercomAccess,
  request: IntercomRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.accessToken}`,
      accept: "application/json",
      "intercom-version": INTERCOM_VERSION,
      "user-agent": "zerodot",
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const answer = await readBody(response);
  if (!response.ok) {
    throw intercomErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
