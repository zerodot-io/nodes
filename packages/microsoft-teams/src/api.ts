// SPDX-License-Identifier: AGPL-3.0-only
import { createHash } from "node:crypto";
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const TEAMS_OAUTH2_CREDENTIAL = "microsoft_teams.oauth2";
export const GRAPH_API = "https://graph.microsoft.com/v1.0";
export const TEAMS_SCOPES = [
  "offline_access",
  "User.Read",
  "Team.ReadBasic.All",
  "Channel.ReadBasic.All",
  "ChannelMessage.Read.All",
  "ChannelMessage.Send",
  "Chat.ReadBasic",
  "Chat.ReadWrite",
] as const;

/** A token is fetched again this long before it ends. */
const REFRESH_WINDOW_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_RETRIES = 3;

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const tenantOf = (data: Record<string, unknown>): string => {
  const tenant = text(data.tenant)?.trim();
  return tenant || "common";
};

type CachedToken = { token: string; expiresAt: number };
const tokenCache = new Map<string, CachedToken>();

/** For tests. */
export const clearTokenCache = () => tokenCache.clear();

const cacheKey = (data: Record<string, unknown>) => {
  const refresh = text(data.refreshToken) ?? "";
  const secret = text(data.clientSecret) ?? "";
  const clientId = text(data.clientId) ?? "";
  const tenant = tenantOf(data);
  const hash = createHash("sha256").update(`${refresh}\n${secret}`).digest("hex");
  return `${tenant}\n${clientId}\n${hash}`;
};

function parseExpiresAt(value: unknown): number | undefined {
  const raw = text(value);
  if (!raw) return undefined;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : undefined;
}

/** An access token for the Microsoft Teams credential. Uses the server-provided token or refreshes it. */
export async function graphToken(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
  options: CallOptions,
): Promise<string> {
  if (credential?.type !== TEAMS_OAUTH2_CREDENTIAL) {
    throw new Error("The node needs a Microsoft Teams OAuth2 credential");
  }
  const data = isObject(credential.data) ? credential.data : {};
  const accessToken = text(data.accessToken);
  const refreshToken = text(data.refreshToken);
  const clientId = text(data.clientId);
  const clientSecret = text(data.clientSecret);
  const expiresAt = parseExpiresAt(data.expiresAt);
  const now = Date.now();

  if (accessToken && (expiresAt === undefined || expiresAt - now > REFRESH_WINDOW_MS)) {
    return accessToken;
  }

  const id = cacheKey(data);
  const cached = tokenCache.get(id);
  if (cached && cached.expiresAt - now > REFRESH_WINDOW_MS) return cached.token;

  if (!refreshToken || !clientId || !clientSecret) {
    if (accessToken) return accessToken;
    throw new Error("The Microsoft Teams credential is not connected to an account yet");
  }

  const tenant = encodeURIComponent(tenantOf(data));
  const tokenUrl = `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`;
  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      scope: TEAMS_SCOPES.join(" "),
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
  tokenCache.set(id, { token, expiresAt: now + seconds * 1000 });
  return token;
}

// ---------------------------------------------------------------------------------------------
// Graph API

export type GraphRequest = {
  method: "GET" | "POST";
  /** After the Graph v1.0 base, starting with `/`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
  /** What the call does, for the error text, for example "list channels". */
  action: string;
};

const HINTS: Record<number, string> = {
  401: " Connect the Microsoft Teams credential again.",
  403: " Check that the app has the required Microsoft Graph permissions and admin consent.",
  404: " Check the team, channel, chat, or message ID.",
  429: " Microsoft Graph is throttling requests. Try again later.",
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

export function urlOf(request: Pick<GraphRequest, "path" | "query">): string {
  const base =
    request.path.startsWith("http://") || request.path.startsWith("https://")
      ? request.path
      : `${GRAPH_API}${request.path}`;
  const url = new URL(base);
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  return url.toString();
}

const retryAfterMs = (header: string | null): number | undefined => {
  if (header === null) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(header);
  if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  return undefined;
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
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });

/** One Graph call. Retries 429 responses with Retry-After. The error text never has the token. */
export async function callGraph(
  token: string,
  request: GraphRequest,
  options: CallOptions,
): Promise<unknown> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(urlOf(request), {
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

    const answer: unknown = await response.json().catch(() => null);
    if (response.status === 429 && attempt < MAX_RETRIES) {
      const wait = retryAfterMs(response.headers.get("retry-after")) ?? 1000 * 2 ** attempt;
      await sleep(Math.min(wait, 30_000), options.signal);
      continue;
    }
    if (!response.ok) throw graphError(response.status, answer, request.action);
    return answer;
  }
}

export type GraphListAnswer = {
  value?: unknown;
  "@odata.nextLink"?: unknown;
};

/** Follows @odata.nextLink and collects `value` items. */
export async function callGraphList(
  token: string,
  request: GraphRequest,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const items: unknown[] = [];
  let next: GraphRequest | null = request;
  while (next && (limit === null || items.length < limit)) {
    const answer = (await callGraph(token, next, options)) as GraphListAnswer | null;
    const value = Array.isArray(answer?.value) ? answer.value : [];
    items.push(...value);
    const link = text(answer?.["@odata.nextLink"]);
    next = link ? { method: "GET", path: link, action: request.action } : null;
  }
  return limit === null ? items : items.slice(0, limit);
}
