// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const SYNCTHING_CREDENTIAL = "syncthing.credential";

export type SyncthingAccess = { baseUrl: string; apiKey: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type SyncthingRequest = {
  method: "GET" | "POST";
  /** Path after the host, for example `/rest/system/status`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The base URL and API key from a credential. */
export function syncthingAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): SyncthingAccess {
  if (!credential || credential.type !== SYNCTHING_CREDENTIAL) {
    throw new Error("The node needs a Syncthing API key credential");
  }
  const { baseUrl, apiKey } = credential.data;
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
    throw new Error('The credential has no "baseUrl"');
  }
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  // The address of the web GUI can end in "/#" or similar. A final /rest is added by the node.
  const base = baseUrl
    .trim()
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .replace(/\/rest$/i, "");
  return { baseUrl: base, apiKey: apiKey.trim() };
}

/** An error from Syncthing. The message never includes the API key. */
export class SyncthingError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "SyncthingError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Syncthing did not accept the API key. Check the key in Syncthing Actions > Settings",
  403: "Syncthing denied this action. Check the API key permissions",
  404: "Syncthing could not find the requested resource. Check the ID and instance URL",
  429: "Syncthing rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["error", "message", "detail"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function syncthingErrorOf(label: string, status: number, answer: unknown): SyncthingError {
  const parts = [`Syncthing ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new SyncthingError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  baseUrl: string,
  path: string,
  query: SyncthingRequest["query"] = {},
): string {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const relative = path.startsWith("/") ? path.slice(1) : path;
  const url = new URL(relative, base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callSyncthing(
  access: SyncthingAccess,
  request: SyncthingRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
    method: request.method,
    headers: {
      "x-api-key": access.apiKey,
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
    throw syncthingErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
