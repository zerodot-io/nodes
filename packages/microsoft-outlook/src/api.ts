// SPDX-License-Identifier: AGPL-3.0-only
import { createHash } from "node:crypto";
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const OUTLOOK_OAUTH2_CREDENTIAL = "microsoft_outlook.oauth2";
export const GRAPH_API = "https://graph.microsoft.com";
export const GRAPH_SCOPE = ["offline_access", "User.Read", "Mail.ReadWrite", "Mail.Send"];

/** A token is fetched again this long before it ends. */
const REFRESH_WINDOW_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_RETRIES = 3;

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type GraphRequest = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** Path after the host, for example `/v1.0/me/messages`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
  headers?: Record<string, string | undefined>;
  /** What the call does, for the error text, for example "list the messages". */
  action: string;
};

export const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const HINTS: Record<number, string> = {
  400: " Check the values of the node.",
  401: " Connect the credential again.",
  403: " Check the Microsoft app permissions and that the account has access.",
  404: " Check the ID.",
  429: " Microsoft Graph limits the number of requests. Try again later.",
};

type CachedToken = { token: string; expiresAt: number };
const tokenCache = new Map<string, CachedToken>();

/** For tests. */
export const clearTokenCache = () => tokenCache.clear();

const tokenUrl = (tenant: string) =>
  `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`;

const cacheKey = (tenant: string, clientId: string, refreshToken: string) =>
  `${tenant}\n${clientId}\n${createHash("sha256").update(refreshToken).digest("hex")}`;

const expiresAtMs = (value: unknown): number | undefined => {
  const raw = text(value);
  if (!raw) return undefined;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : undefined;
};

async function refreshAccessToken(
  credential: Pick<ResolvedCredential, "data">,
  options: CallOptions,
): Promise<string> {
  const tenant = text(credential.data.tenant) ?? "common";
  const clientId = text(credential.data.clientId);
  const clientSecret = text(credential.data.clientSecret);
  const refreshToken = text(credential.data.refreshToken);
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("The Microsoft Outlook credential is not connected to an account yet");
  }

  const id = cacheKey(tenant, clientId, refreshToken);
  const cached = tokenCache.get(id);
  if (cached && cached.expiresAt - Date.now() > REFRESH_WINDOW_MS) return cached.token;

  const response = await fetch(tokenUrl(tenant), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      scope: GRAPH_SCOPE.join(" "),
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
  tokenCache.set(id, { token, expiresAt: Date.now() + seconds * 1000 });
  return token;
}

/** The access token of a credential. Uses the stored token, or refreshes it with Microsoft. */
export async function graphToken(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
  options: CallOptions = {
    signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    timeoutMs: DEFAULT_TIMEOUT_MS,
  },
): Promise<string> {
  if (credential?.type !== OUTLOOK_OAUTH2_CREDENTIAL) {
    throw new Error("The node needs a Microsoft Outlook credential");
  }
  const token = text(credential.data.accessToken);
  const expiresAt = expiresAtMs(credential.data.expiresAt);
  const canRefresh =
    !!text(credential.data.refreshToken) &&
    !!text(credential.data.clientId) &&
    !!text(credential.data.clientSecret);
  if (token && (expiresAt === undefined || expiresAt - Date.now() > REFRESH_WINDOW_MS)) {
    return token;
  }
  if (canRefresh) return await refreshAccessToken(credential, options);
  if (token) return token;
  throw new Error("The Microsoft Outlook credential is not connected to an account yet");
}

/** A clear error from a Microsoft Graph answer: `{ error: { code, message } }`. */
export function graphError(status: number, answer: unknown, action: string): Error {
  const error = isObject(answer) && isObject(answer.error) ? answer.error : {};
  const message = text(error.message) ?? "no message";
  const code = text(error.code);
  const hint = HINTS[status] ?? "";
  return new Error(
    `Microsoft Graph could not ${action} (${status}${code ? ` ${code}` : ""}): ${message}.${hint}`,
  );
}

export function urlOf(request: Pick<GraphRequest, "path" | "query">): string {
  const url = new URL(request.path, GRAPH_API);
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function retryAfterMs(response: Response): number | undefined {
  const value = response.headers.get("retry-after");
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const at = Date.parse(value);
  if (Number.isFinite(at)) return Math.max(0, at - Date.now());
  return undefined;
}

async function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return;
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

/** One call. The error text never has the token. A 202 or empty answer gives `{}`. */
export async function callGraph(
  token: string,
  request: GraphRequest,
  options: CallOptions,
): Promise<unknown> {
  for (let attempt = 0; ; attempt += 1) {
    const signal = AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
    const response = await fetch(urlOf(request), {
      method: request.method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
        ...(request.body ? { "content-type": "application/json" } : {}),
        ...Object.fromEntries(
          Object.entries(request.headers ?? {}).filter((entry): entry is [string, string] => {
            const [, value] = entry;
            return value !== undefined && value !== "";
          }),
        ),
      },
      body: request.body ? JSON.stringify(request.body) : undefined,
      redirect: "error",
      signal,
    });

    if (response.status === 429 && attempt < MAX_RETRIES) {
      const wait = retryAfterMs(response) ?? 1000 * 2 ** attempt;
      await response.arrayBuffer().catch(() => undefined);
      await sleep(wait, options.signal);
      continue;
    }

    if (response.status === 202 || response.status === 204) {
      await response.arrayBuffer().catch(() => undefined);
      return {};
    }

    const raw = await response.text();
    let answer: unknown = null;
    if (raw !== "") {
      try {
        answer = JSON.parse(raw);
      } catch {
        answer = null;
      }
    }
    if (!response.ok) throw graphError(response.status, answer, request.action);
    return answer ?? {};
  }
}
