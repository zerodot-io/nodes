// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const IMMICH_CREDENTIAL = "immich.credential";

export type ImmichAccess = { baseUrl: string; apiKey: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type ImmichRequest = {
  method: "GET" | "POST" | "DELETE";
  /** Path after the host, for example `/api/assets`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The base URL and API key from a credential. */
export function immichAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): ImmichAccess {
  if (!credential || credential.type !== IMMICH_CREDENTIAL) {
    throw new Error("The node needs an Immich API key credential");
  }
  const { baseUrl, apiKey } = credential.data;
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
    throw new Error('The credential has no "baseUrl"');
  }
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  // A final /api is the API address that Immich tools use. The node adds it itself.
  const base = baseUrl
    .trim()
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .replace(/\/api$/i, "");
  return { baseUrl: base, apiKey: apiKey.trim() };
}

/** An error from Immich. The message never includes the API key. */
export class ImmichError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ImmichError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Immich did not accept the API key. Check the key in Immich Account Settings > API Keys",
  403: "Immich denied this action. The API key may lack the required permission",
  404: "Immich could not find the requested resource. Check the ID and instance URL",
  429: "Immich rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["message", "error", "detail"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
    if (Array.isArray(value)) {
      const parts = value
        .filter((item): item is string => typeof item === "string" && item.trim() !== "")
        .map((item) => item.trim());
      if (parts.length > 0) return parts.join("; ");
    }
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function immichErrorOf(label: string, status: number, answer: unknown): ImmichError {
  const parts = [`Immich ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new ImmichError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  baseUrl: string,
  path: string,
  query: ImmichRequest["query"] = {},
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
export async function callImmich(
  access: ImmichAccess,
  request: ImmichRequest,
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
  let parsed = text === "";
  if (text !== "") {
    try {
      answer = JSON.parse(text);
      parsed = true;
    } catch {
      answer = null;
    }
  }

  if (!response.ok) {
    throw immichErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }
  if (!parsed) {
    throw new ImmichError(
      `Immich ${request.method} ${request.path} returned a response that is not JSON (${response.status})`,
      response.status,
    );
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
