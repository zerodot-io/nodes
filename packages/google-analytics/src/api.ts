// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const ANALYTICS_OAUTH2_CREDENTIAL = "google_analytics.oauth2";
export const ANALYTICS_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";

/** The Data API of Google Analytics 4. */
export const DATA_API = "https://analyticsdata.googleapis.com";
/** The Reporting API v4 of Universal Analytics. It also has the user activity search. */
export const REPORTING_API = "https://analyticsreporting.googleapis.com";
/** The Admin API. The credential check uses it. */
export const ADMIN_API = "https://analyticsadmin.googleapis.com";
/** The Management and Metadata APIs v3 of Universal Analytics. */
export const LEGACY_API = "https://www.googleapis.com";

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The access token of a credential. The server refreshes it. */
export function analyticsToken(credential: Pick<ResolvedCredential, "type" | "data"> | null) {
  if (credential?.type === ANALYTICS_OAUTH2_CREDENTIAL) {
    const token = text(credential.data.accessToken);
    if (!token) {
      throw new Error("The Google Analytics credential is not connected to an account yet");
    }
    return token;
  }
  throw new Error("The node needs a Google Analytics credential");
}

export type AnalyticsRequest = {
  api: "data" | "reporting" | "admin" | "legacy";
  method: "GET" | "POST";
  /** After the address of the API. Starts with `/`. */
  path: string;
  query?: Record<string, string | undefined>;
  body?: Record<string, unknown>;
  /** What the call does, for the error text, for example "get the report". */
  action: string;
};

const HINTS: Record<number, string> = {
  401: " Connect the credential again.",
  403: " Check that the account can see the property or view, and turn on the Google Analytics API in the Google Cloud project.",
  404: " Check the property ID or the view ID.",
  429: " Google limits the number of requests. Try again later.",
};

/** A clear error from a Google answer: `{ error: { code, message, status } }`. */
export function analyticsError(status: number, answer: unknown, action: string): Error {
  const error = isObject(answer) && isObject(answer.error) ? answer.error : {};
  const message = text(error.message) ?? "no message";
  const code = text(error.status);
  const hint = HINTS[status] ?? "";
  return new Error(
    `Google Analytics could not ${action} (${status}${code ? ` ${code}` : ""}): ${message}.${hint}`,
  );
}

const BASE: Record<AnalyticsRequest["api"], string> = {
  data: DATA_API,
  reporting: REPORTING_API,
  admin: ADMIN_API,
  legacy: LEGACY_API,
};

export function urlOf(request: Pick<AnalyticsRequest, "api" | "path" | "query">): string {
  const url = new URL(`${BASE[request.api]}${request.path}`);
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(key, value);
  }
  return url.toString();
}

/** One call with a JSON answer. The error text never has the token. */
export async function callAnalytics(
  token: string,
  request: AnalyticsRequest,
  options: CallOptions,
): Promise<unknown> {
  const json = request.body ? JSON.stringify(request.body) : undefined;
  const response = await fetch(urlOf(request), {
    method: request.method,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      ...(json ? { "content-type": "application/json" } : {}),
    },
    body: json,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) throw analyticsError(response.status, answer, request.action);
  return answer;
}
