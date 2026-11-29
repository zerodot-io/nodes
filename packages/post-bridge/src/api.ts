// SPDX-License-Identifier: AGPL-3.0-only
import { isRecord, type ResolvedCredential } from "@zerodot/node-sdk";

export const POST_BRIDGE_CREDENTIAL = "post-bridge.api";
export const POST_BRIDGE_API = "https://api.post-bridge.com";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** The number of items to ask for in one page. */
const PAGE_SIZE = 100;

export type PostBridgeAccess = { apiKey: string; baseUrl: string };

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type QueryValue = string | number | boolean | undefined | readonly string[];

export type PostBridgeRequest = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** Starts with `/`. */
  path: string;
  query?: Record<string, QueryValue>;
  body?: Record<string, unknown>;
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** Check the API address of the credential. */
export function normalizeBaseUrl(raw: unknown): string {
  const value = text(raw);
  if (!value) return POST_BRIDGE_API;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('The Post Bridge credential "baseUrl" is not a valid URL');
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error('The Post Bridge credential "baseUrl" must use http or https');
  }
  return parsed.toString().replace(/\/+$/, "");
}

/** The API key and the API address of a Post Bridge credential. */
export function postBridgeAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): PostBridgeAccess {
  if (!credential || credential.type !== POST_BRIDGE_CREDENTIAL) {
    throw new Error("The node needs a Post Bridge credential");
  }
  const apiKey = text(credential.data.apiKey);
  if (!apiKey) throw new Error('The credential has no "apiKey"');
  return { apiKey, baseUrl: normalizeBaseUrl(credential.data.baseUrl) };
}

/** An error from Post Bridge. `status` is the HTTP status code. */
export class PostBridgeError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "PostBridgeError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  400: "Post Bridge did not accept the request",
  401: "Post Bridge did not accept the API key",
  402: "The plan limit for connected accounts is reached",
  403: "The API key cannot do this call",
  404: "Post Bridge did not find the item",
  429: "The rate limit is reached. Try again later",
  500: "Post Bridge had a server error. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (!isRecord(answer)) return undefined;
  for (const key of ["error", "message", "detail"]) {
    const value = answer[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
    if (Array.isArray(value)) {
      const lines = value.filter((line): line is string => typeof line === "string");
      if (lines.length > 0) return lines.join("; ");
    }
  }
  return undefined;
}

/** The error for a failed call. The text never has the API key. */
export function postBridgeErrorOf(label: string, status: number, answer: unknown): PostBridgeError {
  const parts = [`Post Bridge ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new PostBridgeError(parts.join(". "), status);
}

function urlFor(access: PostBridgeAccess, request: PostBridgeRequest): URL {
  const url = new URL(`${access.baseUrl}${request.path}`);
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value === undefined || value === "") continue;
    if (typeof value === "object") {
      // A list goes in as a repeated key: `platform=a&platform=b`.
      for (const item of value) url.searchParams.append(key, item);
    } else {
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}

/** One call to the Post Bridge API. */
export async function callPostBridge(
  access: PostBridgeAccess,
  request: PostBridgeRequest,
  options: CallOptions,
): Promise<unknown> {
  const response = await fetch(urlFor(access, request), {
    method: request.method,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${access.apiKey}`,
      ...(request.body ? { "content-type": "application/json" } : {}),
    },
    body: request.body ? JSON.stringify(request.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const raw = await response.text();
  let answer: unknown = {};
  if (raw !== "") {
    try {
      answer = JSON.parse(raw);
    } catch {
      answer = null;
    }
  }
  if (!response.ok) {
    throw postBridgeErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }
  return answer ?? {};
}

/**
 * A list. Post Bridge answers with `{ data, meta: { total, offset, limit, next } }`. This follows
 * the pages until it has `limit` items, or all items when `limit` is null.
 */
export async function callPostBridgeList(
  access: PostBridgeAccess,
  request: PostBridgeRequest,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  while (items.length < wanted) {
    const page = await callPostBridge(
      access,
      {
        ...request,
        query: {
          ...request.query,
          offset: items.length,
          limit: Math.min(PAGE_SIZE, wanted - items.length),
        },
      },
      options,
    );
    if (!isRecord(page) || !Array.isArray(page.data) || page.data.length === 0) break;
    items.push(...page.data);
    const meta = isRecord(page.meta) ? page.meta : {};
    const total = typeof meta.total === "number" ? meta.total : undefined;
    const hasNext = meta.next !== null && meta.next !== undefined;
    if (!hasNext && (total === undefined || items.length >= total)) break;
  }
  return items.slice(0, wanted);
}

export type UploadTarget = { mediaId: string; uploadUrl: string; name: string };

/** Read the answer of the call that makes an upload URL. */
export function uploadTargetOf(answer: unknown): UploadTarget {
  if (
    !isRecord(answer) ||
    typeof answer.media_id !== "string" ||
    typeof answer.upload_url !== "string"
  ) {
    throw new Error("Post Bridge did not give a media ID and an upload URL");
  }
  return {
    mediaId: answer.media_id,
    uploadUrl: answer.upload_url,
    name: typeof answer.name === "string" ? answer.name : "",
  };
}

/** Send the bytes to the signed upload URL. This call has no API key. */
export async function putMedia(
  uploadUrl: string,
  bytes: Uint8Array,
  mimeType: string,
  options: CallOptions,
): Promise<void> {
  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "content-type": mimeType },
    body: new Blob([Uint8Array.from(bytes)], { type: mimeType }),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (!response.ok) {
    throw new PostBridgeError(`The media upload failed (${response.status})`, response.status);
  }
}
