// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const SENDGRID_CREDENTIAL = "sendgrid.apiKey";
export const SENDGRID_BASE = "https://api.sendgrid.com";

export type SendGridAccess = { apiKey: string; baseUrl: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type SendGridRequest = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Path after the host, for example `/v3/scopes`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown> | unknown[];
};

const MAX_RETRIES = 3;
const MAX_RETRY_WAIT_MS = 10_000;

/** The access values from a credential. */
export function sendgridAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): SendGridAccess {
  if (!credential || credential.type !== SENDGRID_CREDENTIAL) {
    throw new Error("The node needs a SendGrid API key credential");
  }
  const { apiKey, baseUrl } = credential.data;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  const normalizedBase =
    typeof baseUrl === "string" && baseUrl.trim() !== ""
      ? baseUrl.trim().replace(/\/+$/, "")
      : SENDGRID_BASE;
  return { apiKey: apiKey.trim(), baseUrl: normalizedBase };
}

/** An error from SendGrid. The message never includes the API key. */
export class SendGridError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "SendGridError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  400: "SendGrid rejected the request. Check the fields",
  401: "SendGrid did not accept the API key. Check the key in SendGrid",
  403: "SendGrid denied this action. The API key may lack the required permission",
  404: "SendGrid could not find the requested resource. Check the IDs",
  429: "SendGrid rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  const errors = body.errors;
  if (Array.isArray(errors)) {
    const parts = errors
      .map((entry) => {
        if (typeof entry !== "object" || entry === null) return undefined;
        const error = entry as Record<string, unknown>;
        const message = typeof error.message === "string" ? error.message.trim() : "";
        const field = typeof error.field === "string" ? error.field.trim() : "";
        if (message && field) return `${field}: ${message}`;
        return message || undefined;
      })
      .filter((value): value is string => Boolean(value));
    if (parts.length > 0) return parts.join("; ");
  }
  for (const key of ["message", "error", "detail"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function sendgridErrorOf(label: string, status: number, answer: unknown): SendGridError {
  const parts = [`SendGrid ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new SendGridError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  baseUrl: string,
  path: string,
  query: SendGridRequest["query"] = {},
): string {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const url = new URL(path.replace(/^\/+/, ""), base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(signal.reason instanceof Error ? signal.reason : new Error("Aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function retryWaitMs(response: Response, attempt: number): number {
  // Number(null) is 0, so a missing header must be checked before it is read as a number.
  const retryAfterHeader = response.headers.get("retry-after");
  const retryAfter = retryAfterHeader === null ? Number.NaN : Number(retryAfterHeader);
  if (retryAfterHeader?.trim() && Number.isFinite(retryAfter) && retryAfter >= 0) {
    return Math.min(retryAfter * 1000, MAX_RETRY_WAIT_MS);
  }
  const resetHeader = response.headers.get("x-ratelimit-reset");
  const reset = resetHeader === null ? Number.NaN : Number(resetHeader);
  if (resetHeader?.trim() && Number.isFinite(reset) && reset > 0) {
    const delta = reset * 1000 - Date.now();
    if (delta > 0) return Math.min(delta, MAX_RETRY_WAIT_MS);
  }
  return Math.min(500 * 2 ** attempt, MAX_RETRY_WAIT_MS);
}

function parseAnswer(text: string): unknown {
  if (text === "") return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** One call. Returns parsed JSON, or a success object for empty 202/204 responses. */
export async function callSendGrid(
  access: SendGridAccess,
  request: SendGridRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;

  for (let attempt = 0; ; attempt++) {
    const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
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
    const answer = parseAnswer(text);

    if (response.status === 429 && attempt < MAX_RETRIES) {
      await sleep(retryWaitMs(response, attempt), options.signal);
      continue;
    }

    if (!response.ok) {
      throw sendgridErrorOf(`${request.method} ${request.path}`, response.status, answer);
    }

    if (text === "" || answer === null) {
      if (response.status === 202 || response.status === 204) {
        return { success: true, statusCode: response.status };
      }
      return null;
    }

    if (typeof answer === "object" && !Array.isArray(answer)) {
      return answer as Record<string, unknown>;
    }
    return { value: answer };
  }
}
