// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const NTFY_CREDENTIAL = "ntfy.credential";
export const DEFAULT_SERVER = "https://ntfy.sh";

export type NtfyAccess = { serverUrl: string; accessToken?: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type NtfyRequest = {
  method: "GET" | "POST";
  /** Path after the server URL, for example `/mytopic/json`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The server URL and optional access token from a credential. */
export function ntfyAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): NtfyAccess {
  if (!credential || credential.type !== NTFY_CREDENTIAL) {
    throw new Error("The node needs an ntfy server credential");
  }
  const { serverUrl, accessToken } = credential.data;
  if (typeof serverUrl !== "string" || serverUrl.trim() === "") {
    throw new Error('The credential has no "serverUrl"');
  }
  const token = typeof accessToken === "string" ? accessToken.trim() : "";
  return {
    serverUrl: serverUrl.trim().replace(/\/+$/, ""),
    ...(token ? { accessToken: token } : {}),
  };
}

/** An error from ntfy. The message never includes the access token. */
export class NtfyError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "NtfyError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "ntfy did not accept the access token. Check the token for the server or topic",
  403: "ntfy denied this action. The access token may lack permission for this topic",
  404: "ntfy could not find the requested resource. Check the server URL or topic",
  429: "ntfy rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  for (const key of ["error", "detail", "message"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function ntfyErrorOf(label: string, status: number, answer: unknown): NtfyError {
  const parts = [`ntfy ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new NtfyError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  serverUrl: string,
  path: string,
  query: NtfyRequest["query"] = {},
): string {
  const base = serverUrl.endsWith("/") ? serverUrl : `${serverUrl}/`;
  const relative = path.startsWith("/") ? path.slice(1) : path;
  const url = new URL(relative, base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function parseAnswer(text: string): unknown {
  if (text === "") return null;
  try {
    return JSON.parse(text);
  } catch {
    const lines = text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
    const messages: unknown[] = [];
    for (const line of lines) {
      try {
        messages.push(JSON.parse(line));
      } catch {
        return null;
      }
    }
    return messages.length > 0 ? { messages } : null;
  }
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callNtfy(
  access: NtfyAccess,
  request: NtfyRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.serverUrl, request.path, request.query), {
    method: request.method,
    headers: {
      accept: "application/json",
      "user-agent": "zerodot",
      ...(access.accessToken ? { authorization: `Bearer ${access.accessToken}` } : {}),
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const text = await response.text();
  const answer = parseAnswer(text);

  if (!response.ok) {
    throw ntfyErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
