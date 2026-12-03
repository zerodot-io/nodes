// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const SPOTIFY_CREDENTIAL = "spotify.accessToken";
export const SPOTIFY_BASE = "https://api.spotify.com/v1";

export type SpotifyAccess = { accessToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type SpotifyRequest = {
  method: "GET";
  /** Path after the base, for example `/tracks/123`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
};

/** The access token from a credential. */
export function spotifyAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): SpotifyAccess {
  if (!credential || credential.type !== SPOTIFY_CREDENTIAL) {
    throw new Error("The node needs a Spotify access token credential");
  }
  const { accessToken } = credential.data;
  if (typeof accessToken !== "string" || accessToken.trim() === "") {
    throw new Error('The credential has no "accessToken"');
  }
  return { accessToken: accessToken.trim() };
}

/** An error from Spotify. The message never includes the access token. */
export class SpotifyError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "SpotifyError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Spotify did not accept the access token. Check the token or refresh it",
  403: "Spotify denied this action. The access token may lack the required scope",
  429: "Spotify rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  const error = body.error;
  if (typeof error === "object" && error !== null) {
    const err = error as Record<string, unknown>;
    if (typeof err.message === "string" && err.message.trim() !== "") return err.message.trim();
  }
  if (typeof error === "string" && error.trim() !== "") return error.trim();

  for (const key of ["error_description", "message"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function spotifyErrorOf(label: string, status: number, answer: unknown): SpotifyError {
  const parts = [`Spotify ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new SpotifyError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: SpotifyRequest["query"] = {}): string {
  const url = new URL(SPOTIFY_BASE + path);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callSpotify(
  access: SpotifyAccess,
  request: SpotifyRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const response = await fetch(buildUrl(request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.accessToken}`,
      accept: "application/json",
      "user-agent": "zerodot",
    },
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
    throw spotifyErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
