// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const ONEDRIVE_OAUTH2_CREDENTIAL = "onedrive.oauth2";
export const GRAPH_API = "https://graph.microsoft.com/v1.0";
export const GRAPH_SCOPE = ["offline_access", "Files.ReadWrite"];

/** A token is fetched again this long before it ends. */
const REFRESH_WINDOW_MS = 60_000;

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The access token of a credential. The server refreshes OAuth2 tokens. */
export async function graphToken(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
  _options: CallOptions,
): Promise<string> {
  if (credential?.type === ONEDRIVE_OAUTH2_CREDENTIAL) {
    const token = text(credential.data.accessToken);
    if (!token) throw new Error("The OneDrive credential is not connected to an account yet");
    return token;
  }
  throw new Error("The node needs a OneDrive credential");
}

// ---------------------------------------------------------------------------------------------
// Graph API

export type GraphRequest = {
  method: "GET" | "POST" | "PATCH" | "DELETE" | "PUT";
  /** After the Graph address, starting with `/`, or a full Graph URL. */
  path: string;
  query?: Record<string, string | undefined>;
  /** JSON body. Ignored when `bytes` is set. */
  body?: Record<string, unknown>;
  /** Raw bytes body, for uploads. */
  bytes?: Uint8Array;
  contentType?: string;
  /** What the call does, for the error text, for example "list the files". */
  action: string;
};

const HINTS: Record<number, string> = {
  401: " Connect the credential again.",
  403: " Check that the account can access the file and that the app has Files.ReadWrite permission.",
  404: " Check the item ID or path, and check that the account can see it.",
  429: " Microsoft Graph limits the number of requests. Try again later.",
  503: " Microsoft Graph is busy right now. Try again later.",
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
  const absolute = /^https?:\/\//.test(request.path);
  // The token is sent with every call, so a full URL must stay on the Graph host.
  if (absolute && new URL(request.path).origin !== new URL(GRAPH_API).origin) {
    throw new Error("The link is not a Microsoft Graph address, so the call was not sent");
  }
  const base = absolute ? request.path : `${GRAPH_API}${request.path}`;
  const url = new URL(base);
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(key, value);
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

async function wait(ms: number, signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(signal.reason ?? new Error("aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function send(
  token: string,
  request: GraphRequest,
  options: CallOptions,
  redirect: "follow" | "error" | "manual" = "error",
): Promise<Response> {
  const json =
    request.bytes === undefined && request.body ? JSON.stringify(request.body) : undefined;
  const contentType =
    request.contentType ??
    (json ? "application/json" : request.bytes ? "application/octet-stream" : undefined);
  return await fetch(urlOf(request), {
    method: request.method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(contentType ? { "content-type": contentType } : {}),
    },
    body: request.bytes ? new Uint8Array(request.bytes) : json,
    redirect,
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
}

export type GraphResult = { status: number; body: unknown; headers: Headers };

/** One call with a JSON answer. Retries 429/503 with Retry-After. */
export async function callGraphMeta(
  token: string,
  request: GraphRequest,
  options: CallOptions,
): Promise<GraphResult> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await send(token, request, options);
    const body: unknown = await response.json().catch(() => null);
    if ((response.status === 429 || response.status === 503) && attempt < 3) {
      const delay = retryAfterMs(response);
      if (delay !== undefined && delay <= 30_000) {
        await wait(delay, options.signal);
        continue;
      }
    }
    if (!response.ok) throw graphError(response.status, body, request.action);
    return { status: response.status, body, headers: response.headers };
  }
}

/** One call with a JSON answer. Retries 429/503 with Retry-After. */
export async function callGraph(
  token: string,
  request: GraphRequest,
  options: CallOptions,
): Promise<unknown> {
  return (await callGraphMeta(token, request, options)).body;
}

/** One call with file bytes as the answer. Follows a 302/3xx redirect without sending the token. */
export async function downloadGraph(
  token: string,
  request: GraphRequest,
  options: CallOptions,
): Promise<{ bytes: Uint8Array; contentType?: string; fileName?: string }> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await send(token, request, options, "manual");
    if ((response.status === 429 || response.status === 503) && attempt < 3) {
      const delay = retryAfterMs(response);
      if (delay !== undefined && delay <= 30_000) {
        await wait(delay, options.signal);
        continue;
      }
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw graphError(response.status, null, request.action);
      const file = await fetch(location, {
        redirect: "follow",
        signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
      });
      if (!file.ok)
        throw graphError(file.status, await file.json().catch(() => null), request.action);
      return {
        bytes: new Uint8Array(await file.arrayBuffer()),
        contentType: file.headers.get("content-type") ?? undefined,
      };
    }
    if (!response.ok) {
      throw graphError(response.status, await response.json().catch(() => null), request.action);
    }
    return {
      bytes: new Uint8Array(await response.arrayBuffer()),
      contentType: response.headers.get("content-type") ?? undefined,
    };
  }
}

/** One call with raw bytes. Returns parsed JSON when present. */
export async function uploadGraph(
  token: string,
  request: GraphRequest,
  options: CallOptions,
): Promise<unknown> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await send(token, request, options);
    const answer: unknown = await response.json().catch(() => null);
    if ((response.status === 429 || response.status === 503) && attempt < 3) {
      const delay = retryAfterMs(response);
      if (delay !== undefined && delay <= 30_000) {
        await wait(delay, options.signal);
        continue;
      }
    }
    if (!response.ok) throw graphError(response.status, answer, request.action);
    return answer;
  }
}
