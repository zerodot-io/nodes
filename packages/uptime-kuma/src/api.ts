// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const UK_CREDENTIAL = "uptime-kuma.server";

export type UKAccess = { baseUrl: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type UKRequest = {
  method: "GET";
  /** Path after the base URL, for example `/api/status-page/my-page`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
};

/** The base URL from a credential. */
export function ukAccess(credential: Pick<ResolvedCredential, "type" | "data"> | null): UKAccess {
  if (!credential || credential.type !== UK_CREDENTIAL) {
    throw new Error("The node needs an Uptime Kuma server credential");
  }
  const { baseUrl } = credential.data;
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
    throw new Error('The credential has no "baseUrl"');
  }
  // People paste the address of the dashboard or of a status page. Neither is a part of the
  // base address. Any other path is a sub-path of a proxy, and is kept.
  const base = baseUrl
    .trim()
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .replace(/\/(?:dashboard(?:\/\d+)?|status\/[^/]+)$/i, "");
  if (!/^https?:\/\//i.test(base)) {
    throw new Error('The "baseUrl" must start with http:// or https://');
  }
  return { baseUrl: base };
}

/** An error from Uptime Kuma. The message never includes a push token. */
export class UKError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "UKError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Uptime Kuma denied access. Check the instance URL",
  403: "Uptime Kuma denied this action. Check the instance URL",
  404: "Uptime Kuma did not find the resource. Check the instance URL, status page slug, or push token",
  429: "Uptime Kuma rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  for (const key of ["msg", "message", "detail", "error"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function ukErrorOf(label: string, status: number, answer: unknown): UKError {
  const parts = [`Uptime Kuma ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new UKError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(baseUrl: string, path: string, query: UKRequest["query"] = {}): string {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const relative = path.startsWith("/") ? path.slice(1) : path;
  const url = new URL(relative, base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** A label for errors. Push tokens in the path are redacted. */
function labelOf(request: UKRequest): string {
  const path = request.path.replace(/^(\/api\/push\/)[^/?]+/, "$1<token>");
  return `${request.method} ${path}`;
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callUK(
  access: UKAccess,
  request: UKRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
    method: request.method,
    headers: {
      accept: "application/json",
      "user-agent": "zerodot",
    },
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
    throw ukErrorOf(labelOf(request), response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
