// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const EXCEL_OAUTH2_CREDENTIAL = "microsoft_excel.oauth2";
export const GRAPH_API = "https://graph.microsoft.com/v1.0";
export const EXCEL_SCOPE = "offline_access Files.ReadWrite";

/** A token is fetched again this long before it ends. */
const REFRESH_WINDOW_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_RETRIES = 3;

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const tenantOf = (data: Record<string, unknown>) => text(data.tenant) ?? "common";

export const microsoftTokenUrl = (tenant: string) =>
  `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`;

type CachedToken = { token: string; expiresAt: number };
const tokenCache = new Map<string, CachedToken>();

/** For tests. */
export const clearTokenCache = () => tokenCache.clear();

const cacheKey = (data: Record<string, unknown>) =>
  [tenantOf(data), text(data.clientId), text(data.refreshToken)].join("\n");

const expiresAtMs = (data: Record<string, unknown>): number | undefined => {
  const value = text(data.expiresAt);
  if (!value) return undefined;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? undefined : ms;
};

async function refreshAccessToken(
  data: Record<string, unknown>,
  options: CallOptions,
): Promise<{ token: string; expiresAt: number }> {
  const clientId = text(data.clientId);
  const clientSecret = text(data.clientSecret);
  const refreshToken = text(data.refreshToken);
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("The Microsoft Excel credential is not connected to an account yet");
  }
  const scope = text(data.grantedScope) ?? EXCEL_SCOPE;
  const response = await fetch(microsoftTokenUrl(tenantOf(data)), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      scope,
    }).toString(),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  const answer: unknown = await response.json().catch(() => null);
  const body = isObject(answer) ? answer : {};
  const token = text(body.access_token);
  if (!response.ok || !token) {
    const reason = text(body.error_description) ?? text(body.error) ?? "no answer";
    throw new Error(`Microsoft did not give an access token (${response.status}): ${reason}`);
  }
  const seconds = typeof body.expires_in === "number" ? body.expires_in : 3600;
  return { token, expiresAt: Date.now() + seconds * 1000 };
}

/** The access token of a credential. Uses the stored token, or refreshes it when needed. */
export async function excelToken(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
  options: CallOptions,
): Promise<string> {
  if (credential?.type !== EXCEL_OAUTH2_CREDENTIAL) {
    throw new Error("The node needs a Microsoft Excel OAuth2 credential");
  }
  const data = isObject(credential.data) ? credential.data : {};
  const token = text(data.accessToken);
  const expiresAt = expiresAtMs(data);
  if (token && (expiresAt === undefined || expiresAt - Date.now() > REFRESH_WINDOW_MS)) {
    return token;
  }
  const key = cacheKey(data);
  const cached = tokenCache.get(key);
  if (cached && cached.expiresAt - Date.now() > REFRESH_WINDOW_MS) return cached.token;
  if (!text(data.refreshToken)) {
    if (token) return token;
    throw new Error("The Microsoft Excel credential is not connected to an account yet");
  }
  const fresh = await refreshAccessToken(data, options);
  tokenCache.set(key, fresh);
  return fresh.token;
}

export type GraphRequest = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** Path after the Graph base, for example `/me`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
  /** What the call does, for the error text. */
  action: string;
};

const HINTS: Record<number, string> = {
  401: " Connect the Microsoft credential again.",
  403: " Check that the account has access to the workbook and that Files.ReadWrite is granted.",
  404: " Check the workbook, worksheet, table, or range.",
  429: " Microsoft Graph is limiting requests. Try again later.",
};

/** A clear error from a Graph answer: `{ error: { code, message, innerError } }`. */
export function graphError(status: number, answer: unknown, action: string): Error {
  const error = isObject(answer) && isObject(answer.error) ? answer.error : {};
  const message = text(error.message) ?? "no message";
  const code = text(error.code);
  const hint = HINTS[status] ?? "";
  return new Error(
    `Microsoft Graph could not ${action} (${status}${code ? ` ${code}` : ""}): ${message}.${hint}`,
  );
}

export function graphUrl(request: Pick<GraphRequest, "path" | "query">): string {
  const base = request.path.startsWith("http")
    ? request.path
    : `${GRAPH_API}${request.path.startsWith("/") ? "" : "/"}${request.path}`;
  const url = new URL(base);
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

const retryAfterMs = (response: Response): number | undefined => {
  const value = response.headers.get("retry-after");
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, date - Date.now());
};

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort);
  });

/** One Graph call. Retries 429 responses that include Retry-After. */
export async function callGraph(
  token: string,
  request: GraphRequest,
  options: CallOptions,
): Promise<unknown> {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const response = await fetch(graphUrl(request), {
      method: request.method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
        ...(request.body ? { "content-type": "application/json" } : {}),
      },
      body: request.body ? JSON.stringify(request.body) : undefined,
      redirect: "error",
      signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
    });

    const contentType = response.headers.get("content-type") ?? "";
    const answer: unknown = contentType.includes("application/json")
      ? await response.json().catch(() => null)
      : await response.text().catch(() => null);

    if (response.status === 429 && attempt < MAX_RETRIES) {
      const wait = retryAfterMs(response);
      if (wait !== undefined) {
        await sleep(
          wait,
          AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
        );
        continue;
      }
    }

    if (!response.ok) throw graphError(response.status, answer, request.action);
    return answer;
  }
  throw new Error(`Microsoft Graph could not ${request.action} (429): Too Many Requests.`);
}

/** A Graph call under a workbook prefix. */
export async function callExcel(
  token: string,
  workbookPrefix: string,
  request: Omit<GraphRequest, "path"> & { path: string },
  options: CallOptions,
): Promise<unknown> {
  const path = request.path.startsWith("/")
    ? `${workbookPrefix}${request.path}`
    : `${workbookPrefix}/${request.path}`;
  return await callGraph(token, { ...request, path }, options);
}
