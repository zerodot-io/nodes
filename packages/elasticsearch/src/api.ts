// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const ELASTICSEARCH_CREDENTIAL = "elasticsearch.api";

export type AuthType = "apiKey" | "basic";

export type ElasticsearchAccess = {
  baseUrl: string;
  authorization: string;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type ElasticsearchRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Path after the host, for example `/my-index/_search`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
};

function readString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** The base URL and authorization header from a credential. */
export function elasticsearchAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): ElasticsearchAccess {
  if (!credential || credential.type !== ELASTICSEARCH_CREDENTIAL) {
    throw new Error("The node needs an Elasticsearch credential");
  }

  const baseUrl = readString(credential.data.baseUrl)?.trim();
  if (!baseUrl) {
    throw new Error('The credential has no "baseUrl"');
  }
  if (!/^https?:\/\//i.test(baseUrl)) {
    throw new Error('The "baseUrl" must start with http:// or https://');
  }

  const authType = readString(credential.data.authType)?.trim() || "apiKey";
  if (authType !== "apiKey" && authType !== "basic") {
    throw new Error('The credential "authType" must be "apiKey" or "basic"');
  }

  let authorization: string;
  if (authType === "apiKey") {
    const apiKey = readString(credential.data.apiKey)?.trim();
    if (!apiKey) {
      throw new Error('The credential has no "apiKey"');
    }
    authorization = `ApiKey ${apiKey}`;
  } else {
    const username = readString(credential.data.username)?.trim();
    const password = readString(credential.data.password);
    if (!username) {
      throw new Error('The credential has no "username"');
    }
    if (password === undefined) {
      throw new Error('The credential has no "password"');
    }
    authorization = `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
  }

  return { baseUrl: baseUrl.replace(/\/+$/, ""), authorization };
}

/** An error from Elasticsearch. The message never includes secrets. */
export class ElasticsearchError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ElasticsearchError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  400: "Elasticsearch rejected the request. Check the index, document, or query",
  401: "Elasticsearch did not accept the credentials. Check the authentication settings",
  403: "Elasticsearch denied this action. The credentials may lack permission for this resource",
  404: "Elasticsearch could not find the requested resource. Check the index or document ID",
  409: "Elasticsearch rejected the request because of a version conflict. Check the document version or retry",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  const error = body.error;
  if (typeof error === "string" && error.trim() !== "") return error.trim();
  if (typeof error === "object" && error !== null) {
    const err = error as Record<string, unknown>;
    const reason = typeof err.reason === "string" ? err.reason.trim() : "";
    const type = typeof err.type === "string" ? err.type.trim() : "";
    if (reason && type) return `${type}: ${reason}`;
    if (reason) return reason;
    if (type) return type;
  }
  const message = body.message;
  if (typeof message === "string" && message.trim() !== "") return message.trim();
  return undefined;
}

/** The error for an answer with an error status. */
export function elasticsearchErrorOf(
  label: string,
  status: number,
  answer: unknown,
): ElasticsearchError {
  const parts = [`Elasticsearch ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new ElasticsearchError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  baseUrl: string,
  path: string,
  query: ElasticsearchRequest["query"] = {},
): string {
  const base = baseUrl.replace(/\/+$/, "");
  const suffix = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${base}${suffix}`);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function isNotFoundDocument(answer: unknown): boolean {
  if (typeof answer !== "object" || answer === null || Array.isArray(answer)) return false;
  return (answer as Record<string, unknown>).found === false;
}

/** One call. Returns parsed JSON, or `null` when the answer has no body. */
export async function callElasticsearch(
  access: ElasticsearchAccess,
  request: ElasticsearchRequest,
  options: CallOptions,
): Promise<unknown> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
    method: request.method,
    headers: {
      authorization: access.authorization,
      accept: "application/json",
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
      answer = text;
    }
  }

  if (!response.ok) {
    // Only a GET for a missing document is a normal answer. A DELETE of a missing document fails.
    if (request.method === "GET" && response.status === 404 && isNotFoundDocument(answer)) {
      return answer;
    }
    throw elasticsearchErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  return answer;
}
