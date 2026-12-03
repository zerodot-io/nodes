// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const TAILSCALE_CREDENTIAL = "tailscale.apiKey";
export const TAILSCALE_BASE = "https://api.tailscale.com";

export type TailscaleAccess = { apiKey: string; tailnet: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type TailscaleRequest = {
  method: "GET" | "POST" | "DELETE";
  /** Path after the host, for example `/api/v2/tailnet/-/devices`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The API key and tailnet from a credential. */
export function tailscaleAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): TailscaleAccess {
  if (!credential || credential.type !== TAILSCALE_CREDENTIAL) {
    throw new Error("The node needs a Tailscale API key credential");
  }
  const { apiKey, tailnet } = credential.data;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  if (typeof tailnet !== "string" || tailnet.trim() === "") {
    throw new Error('The credential has no "tailnet"');
  }
  return { apiKey: apiKey.trim(), tailnet: tailnet.trim() };
}

/** An error from Tailscale. The message never includes the API key. */
export class TailscaleError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "TailscaleError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Tailscale did not accept the API key. Check the key in the Tailscale admin console",
  403: "Tailscale denied this action. The API key may lack access to this tailnet or action",
  404: "Tailscale could not find the requested resource. Check the IDs and tailnet",
  429: "Tailscale rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["message", "error", "detail"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function tailscaleErrorOf(
  label: string,
  status: number,
  answer: unknown,
): TailscaleError {
  const parts = [`Tailscale ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new TailscaleError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: TailscaleRequest["query"] = {}): string {
  const url = new URL(path, TAILSCALE_BASE);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callTailscale(
  access: TailscaleAccess,
  request: TailscaleRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.apiKey}`,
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
    throw tailscaleErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
