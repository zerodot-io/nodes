// SPDX-License-Identifier: AGPL-3.0-only
import { randomUUID } from "node:crypto";
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const PAYPAL_CREDENTIAL = "paypal.app";
export const PAYPAL_SANDBOX = "https://api-m.sandbox.paypal.com";
export const PAYPAL_LIVE = "https://api-m.paypal.com";

export type PayPalAccess = {
  clientId: string;
  clientSecret: string;
  baseUrl: string;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type PayPalCall = {
  method: "GET" | "POST";
  /** Path after the host, for example `/v2/checkout/orders`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
  /** When true, a PayPal-Request-Id header is added for idempotent mutations. */
  requestId?: boolean;
};

type Token = { value: string; expiresAt: number };

const tokens = new Map<string, Token>();

export function clearTokenCache(): void {
  tokens.clear();
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The base URL for a credential environment. */
export function baseUrlOf(environment: unknown): string {
  return environment === "live" ? PAYPAL_LIVE : PAYPAL_SANDBOX;
}

/** The connection settings from a PayPal credential. */
export function paypalAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): PayPalAccess {
  if (!credential || credential.type !== PAYPAL_CREDENTIAL) {
    throw new Error("The node needs a PayPal credential");
  }
  const clientId = text(credential.data.clientId);
  if (!clientId) throw new Error('The credential has no "clientId"');
  const clientSecret =
    typeof credential.data.clientSecret === "string" && credential.data.clientSecret !== ""
      ? credential.data.clientSecret
      : undefined;
  if (!clientSecret) throw new Error('The credential has no "clientSecret"');
  return {
    clientId,
    clientSecret,
    baseUrl: baseUrlOf(credential.data.environment),
  };
}

/** An error from PayPal. The message never includes secrets or tokens. */
export class PayPalError extends Error {
  readonly nameCode: string | undefined;
  readonly status: number;
  readonly debugId: string | undefined;
  readonly details: unknown;
  readonly links: unknown;

  constructor(
    message: string,
    status: number,
    extra: { nameCode?: string; debugId?: string; details?: unknown; links?: unknown } = {},
  ) {
    super(message);
    this.name = "PayPalError";
    this.nameCode = extra.nameCode;
    this.status = status;
    this.debugId = extra.debugId;
    this.details = extra.details;
    this.links = extra.links;
  }
}

type PayPalAnswer = Record<string, unknown> & {
  name?: unknown;
  message?: unknown;
  debug_id?: unknown;
  details?: unknown;
  links?: unknown;
  error?: unknown;
  error_description?: unknown;
};

function detailOf(answer: PayPalAnswer | null): string | undefined {
  if (!answer) return undefined;
  if (typeof answer.message === "string" && answer.message.trim()) return answer.message.trim();
  if (typeof answer.error_description === "string" && answer.error_description.trim()) {
    return answer.error_description.trim();
  }
  if (typeof answer.error === "string" && answer.error.trim()) return answer.error.trim();
  return undefined;
}

/** The error for an answer with an error status. Never includes secrets or tokens. */
export function paypalErrorOf(
  label: string,
  status: number,
  answer: PayPalAnswer | null,
): PayPalError {
  const nameCode = typeof answer?.name === "string" ? answer.name : undefined;
  const debugId = typeof answer?.debug_id === "string" ? answer.debug_id : undefined;
  const parts = [`PayPal ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  if (nameCode) parts.push(`Error code ${nameCode}`);
  if (debugId) parts.push(`Debug ID ${debugId}`);
  return new PayPalError(parts.join(". "), status, {
    nameCode,
    debugId,
    details: answer?.details,
    links: answer?.links,
  });
}

function requestSignal(options: CallOptions): AbortSignal {
  return AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(baseUrl: string, path: string, query: PayPalCall["query"] = {}): string {
  const url = new URL(path, baseUrl);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function readBody(response: Response): Promise<PayPalAnswer | null> {
  const body = await response.text();
  if (body === "") return null;
  try {
    return JSON.parse(body) as PayPalAnswer;
  } catch {
    return null;
  }
}

function tokenKey(access: PayPalAccess): string {
  return `${access.baseUrl}\0${access.clientId}\0${access.clientSecret}`;
}

/** Acquires an OAuth2 access token using client credentials. */
export async function getAccessToken(
  access: PayPalAccess,
  options: CallOptions,
  force = false,
): Promise<string> {
  const key = tokenKey(access);
  const cached = tokens.get(key);
  if (!force && cached && cached.expiresAt > Date.now() + 60_000) return cached.value;

  const auth = Buffer.from(`${access.clientId}:${access.clientSecret}`).toString("base64");
  const response = await fetch(buildUrl(access.baseUrl, "/v1/oauth2/token"), {
    method: "POST",
    headers: {
      authorization: `Basic ${auth}`,
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    redirect: "error",
    signal: requestSignal(options),
  });
  const answer = await readBody(response);
  if (!response.ok) {
    throw paypalErrorOf("POST /v1/oauth2/token", response.status, answer);
  }
  const value = text(answer?.access_token);
  const expiresIn = typeof answer?.expires_in === "number" ? answer.expires_in : 0;
  if (!value || expiresIn <= 0) {
    throw new PayPalError("PayPal POST /v1/oauth2/token failed (200). Missing access token", 200);
  }
  const token = { value, expiresAt: Date.now() + expiresIn * 1000 };
  tokens.set(key, token);
  return token.value;
}

async function requestOnce(
  access: PayPalAccess,
  call: PayPalCall,
  options: CallOptions,
  forceToken: boolean,
  requestId: string | undefined,
): Promise<{ response: Response; answer: PayPalAnswer | null }> {
  const token = await getAccessToken(access, options, forceToken);
  const hasBody = call.body !== undefined;
  const response = await fetch(buildUrl(access.baseUrl, call.path, call.query), {
    method: call.method,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      ...(hasBody ? { "content-type": "application/json" } : {}),
      ...(requestId !== undefined ? { "paypal-request-id": requestId } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(call.body) } : {}),
    redirect: "error",
    signal: requestSignal(options),
  });
  return { response, answer: await readBody(response) };
}

/** One authenticated PayPal API call. On 401, refreshes the token once and retries. */
export async function callPaypal(
  access: PayPalAccess,
  call: PayPalCall,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const label = `${call.method} ${call.path}`;
  // One ID for the call. The retry after 401 sends the same ID, so PayPal can match the two.
  const requestId = call.requestId && call.method === "POST" ? randomUUID() : undefined;
  let { response, answer } = await requestOnce(access, call, options, false, requestId);
  if (response.status === 401) {
    tokens.delete(tokenKey(access));
    ({ response, answer } = await requestOnce(access, call, options, true, requestId));
  }
  if (!response.ok) throw paypalErrorOf(label, response.status, answer);
  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? {} : { value: answer };
}
