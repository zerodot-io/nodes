// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const YOURLS_CREDENTIAL = "yourls.api";

export type YourlsAccess = { baseUrl: string; signature: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type YourlsRequest = {
  action: "shorturl" | "expand" | "url-stats" | "db-stats";
  params?: Record<string, string | undefined>;
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The base URL and signature from a credential. */
export function yourlsAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): YourlsAccess {
  if (!credential || credential.type !== YOURLS_CREDENTIAL) {
    throw new Error("The node needs a YOURLS API credential");
  }
  const baseUrl = text(credential.data.baseUrl);
  if (!baseUrl) throw new Error('The credential has no "baseUrl"');
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error('"baseUrl" is not a valid address');
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error('"baseUrl" must start with http:// or https://');
  }
  const signature = text(credential.data.signature);
  if (!signature) throw new Error('The credential has no "signature"');
  return { baseUrl: baseUrl.replace(/\/+$/, ""), signature };
}

/** An error from YOURLS. The message never includes the signature. */
export class YourlsError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "YourlsError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "YOURLS did not accept the signature. Check the signature token in your YOURLS admin Tools",
  403: "YOURLS denied this action. Check the signature token and permissions",
  404: "YOURLS could not find the requested resource. Check the short URL or keyword",
  429: "YOURLS rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  for (const key of ["message", "simple", "error", "detail"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

function statusOf(answer: unknown): number | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  for (const key of ["statusCode", "errorCode"] as const) {
    const value = body[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value.trim());
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function yourlsErrorOf(label: string, status: number, answer: unknown): YourlsError {
  const parts = [`YOURLS ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new YourlsError(parts.join(". "), status);
}

function isFailure(answer: unknown): boolean {
  if (typeof answer !== "object" || answer === null) return false;
  const body = answer as Record<string, unknown>;
  if (body.status === "fail") return true;
  const code = statusOf(answer);
  return code !== undefined && code >= 400;
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callYourls(
  access: YourlsAccess,
  request: YourlsRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const body = new URLSearchParams();
  body.set("signature", access.signature);
  body.set("format", "json");
  body.set("action", request.action);
  for (const [key, value] of Object.entries(request.params ?? {})) {
    if (value === undefined || value === "") continue;
    body.set(key, value);
  }

  const response = await fetch(`${access.baseUrl}/yourls-api.php`, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
      "user-agent": "zerodot",
    },
    body: body.toString(),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const textBody = await response.text();
  let answer: unknown = null;
  if (textBody !== "") {
    try {
      answer = JSON.parse(textBody);
    } catch {
      answer = null;
    }
  }

  if (!response.ok) {
    throw yourlsErrorOf(request.action, response.status, answer);
  }

  if (isFailure(answer)) {
    const code = statusOf(answer) ?? response.status;
    throw yourlsErrorOf(request.action, code, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
