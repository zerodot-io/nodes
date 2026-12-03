// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const GOTIFY_CREDENTIAL = "gotify.credential";

export type GotifyAccess = {
  serverUrl: string;
  appToken: string;
  clientToken?: string;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type GotifyRequest = {
  method: "GET" | "POST" | "DELETE";
  /** Path after the host, for example `/message`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
  auth: "app" | "client" | "none";
};

/** The server URL and tokens from a credential. */
export function gotifyAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): GotifyAccess {
  if (!credential || credential.type !== GOTIFY_CREDENTIAL) {
    throw new Error("The node needs a Gotify server credential");
  }
  const { serverUrl, appToken, clientToken } = credential.data;
  if (typeof serverUrl !== "string" || serverUrl.trim() === "") {
    throw new Error('The credential has no "serverUrl"');
  }
  if (typeof appToken !== "string" || appToken.trim() === "") {
    throw new Error('The credential has no "appToken"');
  }
  const normalizedUrl = serverUrl.trim().replace(/\/+$/, "");
  const normalizedClient =
    typeof clientToken === "string" && clientToken.trim() !== "" ? clientToken.trim() : undefined;
  return {
    serverUrl: normalizedUrl,
    appToken: appToken.trim(),
    ...(normalizedClient ? { clientToken: normalizedClient } : {}),
  };
}

/** An error from Gotify. The message never includes tokens. */
export class GotifyError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GotifyError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Gotify did not accept the token. Check the app or client token in your Gotify server",
  403: "Gotify denied this action. Check that the token has the required access",
  404: "Gotify did not find the requested resource. Check the server URL and resource ID",
  429: "Gotify rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  for (const key of ["errorDescription", "error", "description", "message"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function gotifyErrorOf(label: string, status: number, answer: unknown): GotifyError {
  const parts = [`Gotify ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new GotifyError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  serverUrl: string,
  path: string,
  query: GotifyRequest["query"] = {},
): string {
  const base = serverUrl.endsWith("/") ? serverUrl : `${serverUrl}/`;
  const url = new URL(path.replace(/^\/+/, ""), base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function authHeader(access: GotifyAccess, request: GotifyRequest): Record<string, string> {
  if (request.auth === "none") return {};
  if (request.auth === "app") {
    return { "x-gotify-key": access.appToken };
  }
  if (!access.clientToken) {
    throw new Error(
      `Gotify ${request.method} ${request.path} needs a client token in the credential`,
    );
  }
  return { "x-gotify-key": access.clientToken };
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callGotify(
  access: GotifyAccess,
  request: GotifyRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.serverUrl, request.path, request.query), {
    method: request.method,
    headers: {
      ...authHeader(access, request),
      accept: "application/json",
      "user-agent": "zerodot",
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const text = await response.text();
  let answer: unknown = null;
  if (text !== "") {
    try {
      answer = JSON.parse(text);
    } catch {
      answer = null;
    }
  }

  if (!response.ok) {
    throw gotifyErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
