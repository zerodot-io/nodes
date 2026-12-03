// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const MATRIX_CREDENTIAL = "matrix.accessToken";

export type MatrixAccess = { homeserverUrl: string; accessToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type MatrixRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Path after the homeserver URL, for example `/_matrix/client/v3/joined_rooms`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The homeserver URL and access token from a credential. */
export function matrixAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): MatrixAccess {
  if (!credential || credential.type !== MATRIX_CREDENTIAL) {
    throw new Error("The node needs a Matrix access token credential");
  }
  const { homeserverUrl, accessToken } = credential.data;
  if (typeof homeserverUrl !== "string" || homeserverUrl.trim() === "") {
    throw new Error('The credential has no "homeserverUrl"');
  }
  if (typeof accessToken !== "string" || accessToken.trim() === "") {
    throw new Error('The credential has no "accessToken"');
  }
  return {
    homeserverUrl: homeserverUrl.trim().replace(/\/+$/, ""),
    accessToken: accessToken.trim(),
  };
}

/** An error from Matrix. The message never includes the access token. */
export class MatrixError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "MatrixError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Matrix did not accept the access token. Check the token on the homeserver",
  403: "Matrix denied this action. The access token may lack permission for this room or action",
  404: "Matrix could not find the requested resource. Check the room ID or path",
  429: "Matrix rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["error", "errcode", "message", "detail"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function matrixErrorOf(label: string, status: number, answer: unknown): MatrixError {
  const parts = [`Matrix ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new MatrixError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  homeserverUrl: string,
  path: string,
  query: MatrixRequest["query"] = {},
): string {
  const base = homeserverUrl.replace(/\/+$/, "");
  const url = new URL(base + path);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callMatrix(
  access: MatrixAccess,
  request: MatrixRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.homeserverUrl, request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.accessToken}`,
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
    throw matrixErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
