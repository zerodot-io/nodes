// SPDX-License-Identifier: AGPL-3.0-only
import { isRecord, type ResolvedCredential } from "@zerodot/node-sdk";

export const PUSHOVER_CREDENTIAL = "pushover.api";
export const PUSHOVER_API = "https://api.pushover.net/1";

export type PushoverAccess = {
  apiToken: string;
  userKey: string;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type PushoverCall = {
  method: "GET" | "POST";
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  /** Form fields for POST requests. Sent as application/x-www-form-urlencoded. */
  body?: Record<string, string | number | boolean | undefined>;
};

const optionalText = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
};

/** Extract Pushover access settings from a resolved credential. */
export function pushoverAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): PushoverAccess {
  if (!credential || credential.type !== PUSHOVER_CREDENTIAL) {
    throw new Error("The node needs a Pushover credential");
  }
  const apiToken = optionalText(credential.data.apiToken);
  if (!apiToken) {
    throw new Error('The credential has no "apiToken"');
  }
  const userKey = optionalText(credential.data.userKey);
  if (!userKey) {
    throw new Error('The credential has no "userKey"');
  }
  return { apiToken, userKey };
}

/** An error returned by Pushover. `status` is the HTTP status code. */
export class PushoverError extends Error {
  readonly status: number;
  readonly request: string | undefined;
  readonly errors: string[];
  readonly retryAfter: number | undefined;
  readonly headers: Record<string, string>;

  constructor(
    message: string,
    status: number,
    details: {
      request?: string;
      errors?: string[];
      retryAfter?: number;
      headers?: Record<string, string>;
    } = {},
  ) {
    super(message);
    this.name = "PushoverError";
    this.status = status;
    this.request = details.request;
    this.errors = details.errors ?? [];
    this.retryAfter = details.retryAfter;
    this.headers = details.headers ?? {};
  }
}

const HINTS: Record<number, string> = {
  400: "Pushover rejected the request parameters",
  401: "Pushover did not accept the API token or user key",
  403: "Pushover denied this action",
  404: "Pushover did not find the resource",
  429: "Pushover rate limit reached. Try again later",
  500: "Pushover returned a server error. Try again in 5 seconds",
  502: "Pushover is temporarily unreachable. Try again in 5 seconds",
  503: "Pushover is temporarily unavailable. Try again in 5 seconds",
  504: "Pushover is temporarily unavailable. Try again in 5 seconds",
};

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

const headerOf = (headers: Headers, name: string): string | undefined => {
  const value = headers.get(name);
  return value && value.trim() !== "" ? value.trim() : undefined;
};

function errorDetails(answer: unknown): { request?: string; errors: string[] } {
  if (!isRecord(answer)) return { errors: [] };
  const request = typeof answer.request === "string" ? answer.request : undefined;
  const errors = Array.isArray(answer.errors)
    ? answer.errors.filter((item): item is string => typeof item === "string" && item.trim() !== "")
    : [];
  return { request, errors };
}

/** Build a descriptive error for a failed Pushover response without leaking secrets. */
export function pushoverErrorOf(
  label: string,
  status: number,
  answer: unknown,
  headers: Headers,
): PushoverError {
  const details = errorDetails(answer);
  const parts = [`Pushover ${label} failed (${status})`];
  if (details.errors.length > 0) parts.push(details.errors.join("; "));
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  const retryAfter = retryAfterOf(headers.get("retry-after"));
  if (retryAfter !== undefined) parts.push(`Try again in ${retryAfter} seconds`);
  if (details.request) parts.push(`Request ${details.request}`);

  const quotaHeaders: Record<string, string> = {};
  for (const name of ["x-limit-app-limit", "x-limit-app-remaining", "x-limit-app-reset"]) {
    const value = headerOf(headers, name);
    if (value !== undefined) quotaHeaders[name] = value;
  }

  return new PushoverError(parts.join(". "), status, {
    request: details.request,
    errors: details.errors,
    retryAfter,
    headers: quotaHeaders,
  });
}

function appendParams(
  target: URLSearchParams,
  values: Record<string, string | number | boolean | undefined> | undefined,
) {
  if (!values) return;
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === "") continue;
    target.set(key, String(value));
  }
}

/** Execute one HTTP call against the Pushover REST API. */
export async function callPushover(
  _access: PushoverAccess,
  call: PushoverCall,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const url = new URL(`${PUSHOVER_API}${call.path}`);
  appendParams(url.searchParams, call.query);

  let body: string | undefined;
  if (call.method === "POST") {
    const form = new URLSearchParams();
    appendParams(form, call.body);
    body = form.toString();
  }

  const response = await fetch(url, {
    method: call.method,
    headers: {
      accept: "application/json",
      ...(call.method === "POST"
        ? { "content-type": "application/x-www-form-urlencoded; charset=UTF-8" }
        : {}),
    },
    body,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const text = await response.text();
  let parsed: unknown = {};
  if (text !== "") {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    throw pushoverErrorOf(`${call.method} ${call.path}`, response.status, parsed, response.headers);
  }

  if (isRecord(parsed)) return parsed;
  if (parsed === null) {
    throw new PushoverError(
      `Pushover ${call.method} ${call.path} returned invalid JSON`,
      response.status,
    );
  }
  return {};
}
