// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const BITWARDEN_CREDENTIAL = "bitwarden.oauth2";
export const BITWARDEN_API_BASE = "https://api.bitwarden.com";
export const BITWARDEN_IDENTITY_BASE = "https://identity.bitwarden.com";

export type BitwardenAccess = {
  clientId: string;
  clientSecret: string;
  apiBase: string;
  identityBase: string;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type BitwardenRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Path after the API base, for example `/public/collections`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

const normalizeBase = (value: unknown, fallback: string): string => {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim().replace(/\/+$/, "");
  return trimmed === "" ? fallback : trimmed;
};

/** The OAuth2 access from a credential. */
export function bitwardenAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): BitwardenAccess {
  if (!credential || credential.type !== BITWARDEN_CREDENTIAL) {
    throw new Error("The node needs a Bitwarden OAuth2 credential");
  }
  const { clientId, clientSecret, apiBaseUrl, identityBaseUrl } = credential.data;
  if (typeof clientId !== "string" || clientId.trim() === "") {
    throw new Error('The credential has no "clientId"');
  }
  if (typeof clientSecret !== "string" || clientSecret.trim() === "") {
    throw new Error('The credential has no "clientSecret"');
  }
  return {
    clientId: clientId.trim(),
    clientSecret: clientSecret.trim(),
    apiBase: normalizeBase(apiBaseUrl, BITWARDEN_API_BASE),
    identityBase: normalizeBase(identityBaseUrl, BITWARDEN_IDENTITY_BASE),
  };
}

/** An error from Bitwarden. The message never includes secrets. */
export class BitwardenError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "BitwardenError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Bitwarden did not accept the access token. Check the client credentials",
  403: "Bitwarden denied this action. The organization API key may lack access",
  404: "Bitwarden could not find the requested resource. Check the IDs",
  429: "Bitwarden rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["error_description", "ErrorModel", "message", "error"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
    if (typeof value === "object" && value !== null) {
      const nested = (value as Record<string, unknown>).Message;
      if (typeof nested === "string" && nested.trim() !== "") return nested.trim();
    }
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function bitwardenErrorOf(label: string, status: number, answer: unknown): BitwardenError {
  const parts = [`Bitwarden ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new BitwardenError(parts.join(". "), status);
}

/** The full API URL, with query values. Empty values are left out. */
export function buildUrl(
  base: string,
  path: string,
  query: BitwardenRequest["query"] = {},
): string {
  const baseUrl = base.endsWith("/") ? base : `${base}/`;
  const relative = path.startsWith("/") ? path.slice(1) : path;
  const url = new URL(relative, baseUrl);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function readAnswer(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === "") return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Fetch an OAuth2 bearer token using client credentials. */
export async function fetchToken(access: BitwardenAccess, options: CallOptions): Promise<string> {
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    scope: "api.organization",
    client_id: access.clientId,
    client_secret: access.clientSecret,
  });

  const response = await fetch(`${access.identityBase}/connect/token`, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
      "user-agent": "zerodot",
    },
    body,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const answer = await readAnswer(response);
  if (!response.ok) {
    throw bitwardenErrorOf("POST /connect/token", response.status, answer);
  }

  if (typeof answer !== "object" || answer === null) {
    throw new Error("Bitwarden token response was not a JSON object");
  }
  const token = (answer as Record<string, unknown>).access_token;
  if (typeof token !== "string" || token.trim() === "") {
    throw new Error("Bitwarden token response did not include an access token");
  }
  return token;
}

/** One API call. Returns the JSON object, or `null` when the answer has no body. */
export async function callBitwarden(
  access: BitwardenAccess,
  request: BitwardenRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const token = await fetchToken(access, options);
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.apiBase, request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      "user-agent": "zerodot",
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const answer = await readAnswer(response);
  if (!response.ok) {
    throw bitwardenErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
