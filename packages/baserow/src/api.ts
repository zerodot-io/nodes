// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const BASEROW_CREDENTIAL = "baserow.databaseToken";

export type BaserowAccess = { baseUrl: string; token: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type BaserowRequest = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** Path after the host, for example `/api/database/tables/all-tables/`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** Normalizes and validates a Baserow server URL. */
export function parseServerUrl(raw: unknown): string {
  const value = text(raw);
  if (!value) throw new Error('The credential has no "baseUrl"');
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('"baseUrl" is not a valid address');
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error('"baseUrl" must start with http:// or https://');
  }
  // A query or hash is dropped. A pasted trailing `/api` is dropped too: every path starts with it.
  const path = parsed.pathname.replace(/\/+$/, "").replace(/\/api$/, "");
  return `${parsed.origin}${path}`;
}

/** The connection settings from a Baserow credential. */
export function baserowAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): BaserowAccess {
  if (!credential || credential.type !== BASEROW_CREDENTIAL) {
    throw new Error("The node needs a Baserow credential");
  }
  const baseUrl = parseServerUrl(credential.data.baseUrl);
  const token =
    typeof credential.data.token === "string" && credential.data.token !== ""
      ? credential.data.token
      : undefined;
  if (!token) throw new Error('The credential has no "token"');
  return { baseUrl, token };
}

/** An error from Baserow. The message never includes the token. */
export class BaserowError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "BaserowError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  400: "Baserow rejected the request. Check the parameters",
  401: "Baserow did not accept the token. Check the database token",
  403: "Baserow denied this action. Check the database token permissions",
  404: "Baserow could not find the requested resource. Check the IDs and URL",
  413: "Baserow rejected the request because it was too large",
  429: "Baserow rate limit reached. Try again later",
  503: "Baserow is temporarily unavailable. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  for (const key of ["detail", "error"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function baserowErrorOf(label: string, status: number, answer: unknown): BaserowError {
  const parts = [`Baserow ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new BaserowError(parts.join(". "), status);
}

function requestSignal(options: CallOptions): AbortSignal {
  return AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  baseUrl: string,
  path: string,
  query: BaserowRequest["query"] = {},
): string {
  const url = new URL(`${baseUrl}${path}`);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function readBody(response: Response): Promise<unknown> {
  if (response.status === 204) return null;
  const textBody = await response.text();
  if (textBody === "") return null;
  try {
    return JSON.parse(textBody);
  } catch {
    return null;
  }
}

function shouldRetry(method: BaserowRequest["method"], status: number): boolean {
  return method === "GET" && (status === 429 || status === 503);
}

async function wait(ms: number, signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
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

/** One authenticated call. Returns parsed JSON, or `null` for 204/empty responses. */
export async function callBaserow(
  access: BaserowAccess,
  request: BaserowRequest,
  options: CallOptions,
): Promise<unknown> {
  const url = buildUrl(access.baseUrl, request.path, request.query);
  const hasBody = request.body !== undefined;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(url, {
      method: request.method,
      headers: {
        accept: "application/json",
        authorization: `Token ${access.token}`,
        "user-agent": "zerodot",
        ...(hasBody ? { "content-type": "application/json" } : {}),
      },
      ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
      redirect: "error",
      signal: requestSignal(options),
    });

    const answer = await readBody(response);
    if (response.ok) return answer;
    if (attempt < 2 && shouldRetry(request.method, response.status)) {
      const backoffMs = 500 * (attempt + 1);
      await wait(backoffMs, options.signal);
      continue;
    }
    throw baserowErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  throw new BaserowError(`Baserow ${request.method} ${request.path} failed`, 500);
}
