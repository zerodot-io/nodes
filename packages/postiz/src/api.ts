// SPDX-License-Identifier: AGPL-3.0-only
import { isRecord, type ResolvedCredential } from "@zerodot/node-sdk";

export const POSTIZ_CREDENTIAL = "postiz.api";
/** The API address of Postiz Cloud. A self-hosted server uses `https://your-domain/api/public/v1`. */
export const POSTIZ_API = "https://api.postiz.com/public/v1";

const API_SUFFIX = "/public/v1";

export type PostizAccess = { apiKey: string; baseUrl: string };

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

/** A file for a multipart upload. `data` is base64. */
export type PostizFile = { name: string; mimeType: string; data: string };

export type PostizRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Starts with `/`. */
  path: string;
  query?: Record<string, string | number | undefined>;
  body?: Record<string, unknown>;
  /** A multipart body. The file goes in the field `file`. The fields are text fields. */
  upload?: { file: PostizFile; fields: Record<string, string> };
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/**
 * The API address from the credential. An empty value means Postiz Cloud. The address can end with
 * `/public/v1` or not. This adds `/public/v1` when it is not there.
 */
export function normalizeBaseUrl(raw: unknown): string {
  const value = text(raw);
  if (!value) return POSTIZ_API;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('The Postiz credential "baseUrl" is not a valid URL');
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error('The Postiz credential "baseUrl" must use http or https');
  }
  const path = parsed.pathname.replace(/\/+$/, "");
  const full = path.endsWith(API_SUFFIX) ? path : `${path}${API_SUFFIX}`;
  return `${parsed.origin}${full}`;
}

/** The API key and the API address of a Postiz credential. */
export function postizAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): PostizAccess {
  if (!credential || credential.type !== POSTIZ_CREDENTIAL) {
    throw new Error("The node needs a Postiz credential");
  }
  const apiKey = text(credential.data.apiKey);
  if (!apiKey) throw new Error('The credential has no "apiKey"');
  return { apiKey, baseUrl: normalizeBaseUrl(credential.data.baseUrl) };
}

/** An error from Postiz. `status` is the HTTP status code. */
export class PostizError extends Error {
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "PostizError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const HINTS: Record<number, string> = {
  400: "Postiz did not accept the request. Check the fields",
  401: "Postiz did not accept the API key",
  402: "The plan of this account does not allow this call",
  403: "The API key does not own this resource",
  404: "Postiz did not find the endpoint or the item",
  413: "The request is too large. Upload the media first and use its path",
  429: "The Postiz rate limit is reached. Try again later",
  500: "Postiz had a server error. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (!isRecord(answer)) return undefined;
  const message = answer.message;
  if (typeof message === "string" && message.trim() !== "") return message.trim();
  if (Array.isArray(message)) {
    const parts = message.filter((entry): entry is string => typeof entry === "string");
    if (parts.length > 0) return parts.join("; ");
  }
  const error = answer.error;
  return typeof error === "string" && error.trim() !== "" ? error.trim() : undefined;
}

/** The error for a failed response. It never has the API key. */
export function postizErrorOf(
  label: string,
  status: number,
  answer: unknown,
  retryAfter?: number,
): PostizError {
  const parts = [`Postiz ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (retryAfter !== undefined) parts.push(`Try again in ${retryAfter} seconds`);
  return new PostizError(parts.join(". "), status, retryAfter);
}

function urlFor(access: PostizAccess, request: PostizRequest): URL {
  const url = new URL(`${access.baseUrl}${request.path}`);
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  return url;
}

function bodyOf(request: PostizRequest): { body?: FormData | string; json: boolean } {
  if (request.upload) {
    const form = new FormData();
    const { file, fields } = request.upload;
    form.set(
      "file",
      new Blob([Buffer.from(file.data, "base64")], { type: file.mimeType }),
      file.name,
    );
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    return { body: form, json: false };
  }
  if (request.body) return { body: JSON.stringify(request.body), json: true };
  return { json: false };
}

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

/**
 * One call to the Postiz Public API. The API key goes in the `Authorization` header with no prefix.
 * An empty answer gives `null`.
 */
export async function callPostiz(
  access: PostizAccess,
  request: PostizRequest,
  options: CallOptions,
): Promise<unknown> {
  const { body, json } = bodyOf(request);
  const response = await fetch(urlFor(access, request), {
    method: request.method,
    headers: {
      accept: "application/json",
      authorization: access.apiKey,
      "user-agent": "zerodot",
      ...(json ? { "content-type": "application/json" } : {}),
    },
    body,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const raw = await response.text();
  let answer: unknown = null;
  if (raw !== "") {
    try {
      answer = JSON.parse(raw);
    } catch {
      answer = raw;
    }
  }

  if (!response.ok) {
    throw postizErrorOf(
      `${request.method} ${request.path}`,
      response.status,
      answer,
      retryAfterOf(response.headers.get("retry-after")),
    );
  }
  return answer;
}
