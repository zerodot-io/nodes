// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const SIGNOZ_CREDENTIAL = "signoz.apiKey";

export type SigNozAccess = { baseUrl: string; apiKey: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type SigNozRequest = {
  method: "GET" | "POST";
  /** Path after the host, for example `/api/v2/dashboards`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The base URL and API key from a credential. */
export function signozAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): SigNozAccess {
  if (!credential || credential.type !== SIGNOZ_CREDENTIAL) {
    throw new Error("The node needs a SigNoz API key credential");
  }
  const { baseUrl, apiKey } = credential.data;
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
    throw new Error('The credential has no "baseUrl"');
  }
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  return { baseUrl: baseUrl.trim().replace(/\/+$/, ""), apiKey: apiKey.trim() };
}

/** An error from SigNoz. The message never includes the API key. */
export class SigNozError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "SigNozError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "SigNoz did not accept the API key. Check the key in SigNoz settings",
  403: "SigNoz denied this action. The API key may lack the required permission",
  404: "SigNoz could not find the requested resource. Check the ID and base URL",
  429: "SigNoz rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["message", "detail", "error", "err"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
    if (typeof value === "object" && value !== null) {
      const nested = (value as Record<string, unknown>).message;
      if (typeof nested === "string" && nested.trim() !== "") return nested.trim();
    }
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function signozErrorOf(label: string, status: number, answer: unknown): SigNozError {
  const parts = [`SigNoz ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new SigNozError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  baseUrl: string,
  path: string,
  query: SigNozRequest["query"] = {},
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
export async function callSigNoz(
  access: SigNozAccess,
  request: SigNozRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
    method: request.method,
    headers: {
      "SIGNOZ-API-KEY": access.apiKey,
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
    throw signozErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
