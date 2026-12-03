// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const PLANE_CREDENTIAL = "plane.apiKey";
export const DEFAULT_BASE_URL = "https://api.plane.so";

export type PlaneAccess = { apiKey: string; baseUrl: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type PlaneRequest = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** Path after the base address, for example `/api/v2/users/me/`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The API key and base address from a credential. */
export function planeAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): PlaneAccess {
  if (!credential || credential.type !== PLANE_CREDENTIAL) {
    throw new Error("The node needs a Plane API key credential");
  }
  const { apiKey, baseUrl } = credential.data;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  const raw = typeof baseUrl === "string" && baseUrl.trim() !== "" ? baseUrl.trim() : null;
  const base = (raw ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) {
    throw new Error('The "baseUrl" must start with http:// or https://');
  }
  return { apiKey: apiKey.trim(), baseUrl: base };
}

/** An error from Plane. The message never includes the API key. */
export class PlaneError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "PlaneError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Plane did not accept the API key. Check the key in Plane",
  403: "Plane denied this action. The API key may lack access to this workspace or resource",
  404: "Plane could not find the requested resource. Check the workspace slug, project ID, or work item ID",
  429: "Plane rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  const parts: string[] = [];
  for (const key of ["detail", "message", "error", "err"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") {
      parts.push(value.trim());
      break;
    }
  }

  const errors = body.errors;
  if (Array.isArray(errors)) {
    for (const entry of errors) {
      if (typeof entry === "string") {
        const value = entry.trim();
        if (value) parts.push(value);
        continue;
      }
      if (typeof entry !== "object" || entry === null) continue;
      const item = entry as Record<string, unknown>;
      const message = typeof item.message === "string" ? item.message.trim() : "";
      const field = typeof item.field === "string" ? item.field.trim() : "";
      if (message && field) parts.push(`${field}: ${message}`);
      else if (message || field) parts.push(message || field);
    }
  }
  return parts.length > 0 ? parts.join(". ") : undefined;
}

/** The error for an answer with an error status. */
export function planeErrorOf(label: string, status: number, answer: unknown): PlaneError {
  const parts = [`Plane ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new PlaneError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(baseUrl: string, path: string, query: PlaneRequest["query"] = {}): string {
  const url = new URL(`${baseUrl}${path}`);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callPlane(
  access: PlaneAccess,
  request: PlaneRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
    method: request.method,
    headers: {
      "X-API-Key": access.apiKey,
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
    throw planeErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
