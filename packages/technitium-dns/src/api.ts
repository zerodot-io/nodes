// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const TECHNITIUM_DNS_CREDENTIAL = "technitium_dns.apiToken";

export type TechnitiumDnsAccess = { serverUrl: string; apiToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type TechnitiumDnsRequest = {
  method: "GET" | "POST";
  /** Path after the server URL, for example `/api/zones/list`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
};

/** The server URL and API token from a credential. */
export function technitiumDnsAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): TechnitiumDnsAccess {
  if (!credential || credential.type !== TECHNITIUM_DNS_CREDENTIAL) {
    throw new Error("The node needs a Technitium DNS API token credential");
  }
  const { serverUrl, apiToken } = credential.data;
  if (typeof serverUrl !== "string" || serverUrl.trim() === "") {
    throw new Error('The credential has no "serverUrl"');
  }
  if (typeof apiToken !== "string" || apiToken.trim() === "") {
    throw new Error('The credential has no "apiToken"');
  }
  return {
    serverUrl: serverUrl.trim().replace(/\/+$/, ""),
    apiToken: apiToken.trim(),
  };
}

/** An error from Technitium DNS. The message never includes the API token. */
export class TechnitiumDnsError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "TechnitiumDnsError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Technitium DNS did not accept the API token. Check the token in Technitium DNS",
  403: "Technitium DNS denied this action. The API token may lack access to this zone or action",
  404: "Technitium DNS could not find the requested resource. Check the server URL and IDs",
  429: "Technitium DNS rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["errorMessage", "error", "message", "status"] as const) {
    const value = body[key];
    if (key === "status") {
      if (value === "ok" || value === "error" || value === "invalid-token") continue;
    }
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  if (body.status === "invalid-token") return "Invalid or expired token";
  return undefined;
}

/** The error for an answer with an error status. */
export function technitiumDnsErrorOf(
  label: string,
  status: number,
  answer: unknown,
): TechnitiumDnsError {
  const parts = [`Technitium DNS ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new TechnitiumDnsError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  serverUrl: string,
  path: string,
  query: TechnitiumDnsRequest["query"] = {},
): string {
  const base = serverUrl.endsWith("/") ? serverUrl : `${serverUrl}/`;
  const url = new URL(path.replace(/^\/+/, ""), base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callTechnitiumDns(
  access: TechnitiumDnsAccess,
  request: TechnitiumDnsRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const response = await fetch(buildUrl(access.serverUrl, request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.apiToken}`,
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
    throw technitiumDnsErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    const body = answer as Record<string, unknown>;
    if (body.status === "error" || body.status === "invalid-token") {
      const status = body.status === "invalid-token" ? 401 : 400;
      throw technitiumDnsErrorOf(`${request.method} ${request.path}`, status, answer);
    }
    return body;
  }
  return answer === null ? null : { value: answer };
}
