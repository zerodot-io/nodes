// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const YOUTUBE_CREDENTIAL = "youtube.accessToken";
export const YOUTUBE_BASE = "https://www.googleapis.com/youtube/v3";

export type YouTubeAccess = { accessToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type YouTubeRequest = {
  method: "GET";
  /** Path after the host, for example `/videos`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
};

/** The access token from a credential. */
export function youtubeAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): YouTubeAccess {
  if (!credential || credential.type !== YOUTUBE_CREDENTIAL) {
    throw new Error("The node needs a YouTube access token credential");
  }
  const { accessToken } = credential.data;
  if (typeof accessToken !== "string" || accessToken.trim() === "") {
    throw new Error('The credential has no "accessToken"');
  }
  return { accessToken: accessToken.trim() };
}

/** An error from YouTube. The message never includes the access token. */
export class YouTubeError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "YouTubeError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "YouTube did not accept the access token. Check the OAuth token and its scopes",
  403: "YouTube denied this action. The token may lack access, or the API quota may be exhausted",
  404: "YouTube did not find the requested resource. Check the ID",
  429: "YouTube rate limit reached. Try again later",
};

type YouTubeErrorItem = { message?: unknown; reason?: unknown };

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  const error = body.error;
  if (typeof error !== "object" || error === null) return undefined;
  const err = error as Record<string, unknown>;

  if (Array.isArray(err.errors)) {
    const parts = err.errors
      .map((item) => {
        if (typeof item !== "object" || item === null) return undefined;
        const entry = item as YouTubeErrorItem;
        const message =
          typeof entry.message === "string"
            ? entry.message
            : typeof entry.reason === "string"
              ? entry.reason
              : undefined;
        return message?.trim() || undefined;
      })
      .filter((part): part is string => Boolean(part));
    if (parts.length > 0) return parts.join("; ");
  }

  if (typeof err.message === "string" && err.message.trim() !== "") return err.message.trim();
  return undefined;
}

/** The error for an answer with an error status. */
export function youtubeErrorOf(label: string, status: number, answer: unknown): YouTubeError {
  const parts = [`YouTube ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new YouTubeError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: YouTubeRequest["query"] = {}): string {
  const base = YOUTUBE_BASE.endsWith("/") ? YOUTUBE_BASE : `${YOUTUBE_BASE}/`;
  const url = new URL(path.replace(/^\//, ""), base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callYouTube(
  access: YouTubeAccess,
  request: YouTubeRequest,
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
    throw youtubeErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
