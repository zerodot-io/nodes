// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const CLOUDFLARE_CREDENTIAL = "cloudflare.apiToken";
export const CLOUDFLARE_BASE = "https://api.cloudflare.com/client/v4";

export type CloudflareAccess = { apiToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type CloudflareRequest = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** Path after /client/v4, for example `/zones`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The API token from a credential. */
export function cloudflareAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): CloudflareAccess {
  if (!credential || credential.type !== CLOUDFLARE_CREDENTIAL) {
    throw new Error("The node needs a Cloudflare API token credential");
  }
  const { apiToken } = credential.data;
  if (typeof apiToken !== "string" || apiToken.trim() === "") {
    throw new Error('The credential has no "apiToken"');
  }
  return { apiToken: apiToken.trim() };
}

/** An error from Cloudflare. The message never includes the API token. */
export class CloudflareError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "CloudflareError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Cloudflare did not accept the API token. Check the token permissions",
  403: "Cloudflare denied this action. The API token may lack permission for this resource",
  404: "Cloudflare did not find the resource. Check the zone or record ID",
  429: "Cloudflare rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  if (Array.isArray(body.errors)) {
    const parts = body.errors
      .map((item) => {
        if (typeof item !== "object" || item === null) return undefined;
        const err = item as { message?: unknown };
        return typeof err.message === "string" && err.message.trim()
          ? err.message.trim()
          : undefined;
      })
      .filter((part): part is string => Boolean(part));
    if (parts.length > 0) return parts.join("; ");
  }
  for (const key of ["message", "error"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function cloudflareErrorOf(label: string, status: number, answer: unknown): CloudflareError {
  const parts = [`Cloudflare ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new CloudflareError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: CloudflareRequest["query"] = {}): string {
  const base = CLOUDFLARE_BASE.replace(/\/+$/, "");
  const suffix = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${base}${suffix}`);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the parsed JSON object, or `null` when the answer has no body. */
export async function callCloudflare(
  access: CloudflareAccess,
  request: CloudflareRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.apiToken}`,
      accept: "application/json",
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
      answer = text;
    }
  }

  if (!response.ok) {
    throw cloudflareErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
