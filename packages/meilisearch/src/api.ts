// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const MEILISEARCH_CREDENTIAL = "meilisearch.api";

export type MeilisearchAccess = { baseUrl: string; apiKey: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type MeilisearchRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Path after the host, for example `/indexes/movies/search`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** Normalizes and validates a Meilisearch server URL. */
export function parseServerUrl(raw: unknown): string {
  const value = text(raw);
  if (!value) throw new Error('The credential has no "baseUrl"');
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('"baseUrl" is not a valid address');
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error('"baseUrl" must start with http:// or https://');
  }
  return value.replace(/\/+$/, "");
}

/** The connection settings from a Meilisearch credential. */
export function meilisearchAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): MeilisearchAccess {
  if (!credential || credential.type !== MEILISEARCH_CREDENTIAL) {
    throw new Error("The node needs a Meilisearch credential");
  }
  const baseUrl = parseServerUrl(credential.data.baseUrl);
  const apiKey =
    typeof credential.data.apiKey === "string" && credential.data.apiKey.trim() !== ""
      ? credential.data.apiKey.trim()
      : undefined;
  if (!apiKey) throw new Error('The credential has no "apiKey"');
  return { baseUrl, apiKey };
}

/** An error from Meilisearch. The message never includes the API key. */
export class MeilisearchError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly type: string | undefined;
  readonly link: string | undefined;

  constructor(
    message: string,
    status: number,
    details: { code?: string; type?: string; link?: string } = {},
  ) {
    super(message);
    this.name = "MeilisearchError";
    this.status = status;
    this.code = details.code;
    this.type = details.type;
    this.link = details.link;
  }
}

const HINTS: Record<number, string> = {
  401: "Meilisearch did not accept the API key. Check the API key",
  403: "Meilisearch denied this action. The API key may lack access to this resource",
  404: "Meilisearch could not find the requested resource. Check the index UID, document ID, or task UID",
};

function detailOf(answer: unknown): {
  message?: string;
  code?: string;
  type?: string;
  link?: string;
} {
  if (typeof answer !== "object" || answer === null) return {};
  const body = answer as Record<string, unknown>;
  const read = (key: string) => {
    const value = body[key];
    return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
  };
  return {
    message: read("message"),
    code: read("code"),
    type: read("type"),
    link: read("link"),
  };
}

/** The error for an answer with an error status. */
export function meilisearchErrorOf(
  label: string,
  status: number,
  answer: unknown,
): MeilisearchError {
  const parts = [`Meilisearch ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail.message) parts.push(detail.message);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (detail.code) parts.push(`Error code ${detail.code}`);
  return new MeilisearchError(parts.join(". "), status, detail);
}

function requestSignal(options: CallOptions): AbortSignal {
  return AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  baseUrl: string,
  path: string,
  query: MeilisearchRequest["query"] = {},
): string {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const relative = path.startsWith("/") ? path.slice(1) : path;
  const url = new URL(relative, base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON value, or `null` when the answer has no body. */
export async function callMeilisearch(
  access: MeilisearchAccess,
  request: MeilisearchRequest,
  options: CallOptions,
): Promise<unknown> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.apiKey}`,
      accept: "application/json",
      "user-agent": "zerodot",
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    redirect: "error",
    signal: requestSignal(options),
  });

  const textBody = await response.text();
  let answer: unknown = null;
  if (textBody !== "") {
    try {
      answer = JSON.parse(textBody);
    } catch {
      answer = null;
    }
  }

  if (!response.ok) {
    throw meilisearchErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  return answer;
}
