// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const SIMPLE_ANALYTICS_CREDENTIAL = "simpleAnalytics.apiKey";
export const SIMPLE_ANALYTICS_API = "https://simpleanalytics.com";

export type SimpleAnalyticsAccess = { apiKey: string; userId: string | undefined };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

/** The API key and the user ID of a credential. */
export function simpleAnalyticsAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): SimpleAnalyticsAccess {
  if (!credential || credential.type !== SIMPLE_ANALYTICS_CREDENTIAL) {
    throw new Error("The node needs a Simple Analytics credential");
  }
  const { apiKey, userId } = credential.data;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  const id = typeof userId === "string" && userId.trim() !== "" ? userId.trim() : undefined;
  return { apiKey: apiKey.trim(), userId: id };
}

/** An error that Simple Analytics gave. `code` is the code of the answer, such as `BADGE_REQUIRED`. */
export class SimpleAnalyticsError extends Error {
  readonly code: string | undefined;
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, code?: string, retryAfter?: number) {
    super(message);
    this.name = "SimpleAnalyticsError";
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

type SimpleAnalyticsAnswer = Record<string, unknown> & {
  ok?: boolean;
  error?: string;
  code?: string;
};

/** Short help for the errors that people see most. */
const HINTS: Record<number, string> = {
  401: "Simple Analytics did not accept the API key. Check the key",
  403: "The key has no access. Check the plan, the website, and the key",
  423: "The website is locked. Put the badge back on the website, or change the plan",
  429: "Simple Analytics limits the requests. Try again later",
};

/** The error for an answer with an error status. The text never has the key. */
export function simpleAnalyticsErrorOf(
  label: string,
  status: number,
  answer: SimpleAnalyticsAnswer | null,
) {
  const parts = [`Simple Analytics ${label} failed (${status})`];
  if (typeof answer?.error === "string" && answer.error) parts.push(answer.error);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  const code = typeof answer?.code === "string" ? answer.code : undefined;
  if (code !== undefined) parts.push(`Error code ${code}`);
  return new SimpleAnalyticsError(parts.join(". "), status, code);
}

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

export type Call = {
  method: "GET" | "POST";
  /** The path after the host, such as `/api/websites`. */
  path: string;
  /** The query of the address. Empty values are left out. */
  query?: Record<string, unknown>;
  /** A JSON body. */
  body?: Record<string, unknown>;
  /** Send the User-Id header too. The Admin API and the export need it. */
  admin?: boolean;
  /** Read the answer as text, not as JSON. The result is `{ text }`. */
  text?: boolean;
};

/** The query text. Empty values are left out. */
export function searchOf(query: Record<string, unknown> | undefined): URLSearchParams {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  return search;
}

const objectOf = (raw: string): SimpleAnalyticsAnswer | null => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as SimpleAnalyticsAnswer)
      : null;
  } catch {
    return null;
  }
};

/** One call. HTTP 429 means a rate limit. */
export async function callSimpleAnalytics(
  access: SimpleAnalyticsAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const url = new URL(`${SIMPLE_ANALYTICS_API}${call.path}`);
  for (const [key, value] of searchOf(call.query)) url.searchParams.append(key, value);
  const label = `${call.method} ${call.path.split("/").slice(0, 3).join("/")}`;
  const hasBody = call.body !== undefined && call.method !== "GET";
  const headers: Record<string, string> = {
    "Api-Key": access.apiKey,
    Accept: call.text ? "*/*" : "application/json",
  };
  if (call.admin && access.userId) headers["User-Id"] = access.userId;
  if (hasBody) headers["Content-Type"] = "application/json";
  const response = await fetch(url, {
    method: call.method,
    headers,
    body: hasBody ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (response.status === 429) {
    const retryAfter = retryAfterOf(response.headers.get("retry-after"));
    const wait = retryAfter === undefined ? "" : ` Try again in ${retryAfter} seconds`;
    throw new SimpleAnalyticsError(
      `Simple Analytics ${label} failed (429). ${HINTS[429]}.${wait}`,
      429,
      "rate_limited",
      retryAfter,
    );
  }
  const raw = await response.text();
  const answer = objectOf(raw);
  if (!response.ok || answer?.ok === false) {
    throw simpleAnalyticsErrorOf(label, response.status, answer);
  }
  if (call.text) return { text: raw };
  return answer ?? {};
}
