// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const GRAPHQL_CREDENTIAL = "graphql.endpoint";

export type GraphqlAccess = {
  endpoint: string;
  headers: Record<string, string>;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type GraphqlRequest = {
  query: string;
  variables?: Record<string, unknown>;
  operationName?: string;
};

/** An error from a GraphQL endpoint. The message never includes credential secrets. */
export class GraphqlError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GraphqlError";
    this.status = status;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** Parse the optional custom headers JSON from the credential. */
export function parseHeaders(value: unknown): Record<string, string> {
  if (value === undefined || value === null || value === "") return {};
  if (typeof value !== "string") {
    throw new Error('The credential "headers" must be a JSON string');
  }
  const trimmed = value.trim();
  if (!trimmed) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('The credential "headers" must be valid JSON');
  }

  const record = asRecord(parsed);
  if (!record) {
    throw new Error('The credential "headers" must be a JSON object');
  }

  const headers: Record<string, string> = {};
  for (const [key, headerValue] of Object.entries(record)) {
    if (typeof headerValue !== "string") {
      throw new Error(`The credential header "${key}" must be a string`);
    }
    headers[key] = headerValue;
  }
  return headers;
}

/**
 * Merge header maps. Header names are case-insensitive: a later name replaces an
 * earlier one that differs only in case, so one value is sent per header.
 */
export function mergeHeaders(...maps: Record<string, string>[]): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const map of maps) {
    for (const [name, value] of Object.entries(map)) {
      for (const existing of Object.keys(merged)) {
        if (existing.toLowerCase() === name.toLowerCase()) delete merged[existing];
      }
      merged[name] = value;
    }
  }
  return merged;
}

/** The endpoint and headers from a credential. */
export function graphqlAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): GraphqlAccess {
  if (!credential || credential.type !== GRAPHQL_CREDENTIAL) {
    throw new Error("The node needs a GraphQL endpoint credential");
  }

  const endpoint = credential.data.endpoint;
  if (typeof endpoint !== "string" || endpoint.trim() === "") {
    throw new Error('The credential has no "endpoint"');
  }

  const trimmedEndpoint = endpoint.trim();
  let url: URL;
  try {
    url = new URL(trimmedEndpoint);
  } catch {
    throw new Error('The credential "endpoint" must be a valid URL');
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error('The credential "endpoint" must use http or https');
  }

  const headers = parseHeaders(credential.data.headers);
  const bearerToken = credential.data.bearerToken;
  const bearer: Record<string, string> =
    typeof bearerToken === "string" && bearerToken.trim() !== ""
      ? { authorization: `Bearer ${bearerToken.trim()}` }
      : {};

  return { endpoint: url.toString(), headers: mergeHeaders(headers, bearer) };
}

const HINTS: Record<number, string> = {
  401: "The endpoint rejected the credentials. Check the bearer token or headers",
  403: "The endpoint denied this request. Check the credentials and permissions",
  404: "The endpoint was not found. Check the endpoint URL",
  429: "The endpoint rate limit was reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  const record = asRecord(answer);
  if (!record) return undefined;

  if (Array.isArray(record.errors) && record.errors.length > 0) {
    const first = asRecord(record.errors[0]);
    const message = first?.message;
    if (typeof message === "string" && message.trim() !== "") return message.trim();
  }

  for (const key of ["message", "error", "detail"] as const) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function graphqlErrorOf(status: number, answer: unknown): GraphqlError {
  const parts = [`GraphQL request failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new GraphqlError(parts.join(". "), status);
}

/** Parse a variables JSON string into an object. */
export function parseVariables(value: string | undefined): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error("Variables must be valid JSON");
  }

  const record = asRecord(parsed);
  if (!record) {
    throw new Error("Variables must be a JSON object");
  }
  return record;
}

/** One GraphQL request. Returns the parsed JSON response body. */
export async function callGraphql(
  access: GraphqlAccess,
  request: GraphqlRequest,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const body: Record<string, unknown> = { query: request.query };
  if (request.variables !== undefined) body.variables = request.variables;
  if (request.operationName !== undefined && request.operationName.trim() !== "") {
    body.operationName = request.operationName.trim();
  }

  const response = await fetch(access.endpoint, {
    method: "POST",
    headers: mergeHeaders(
      {
        accept: "application/json",
        "content-type": "application/json",
        "user-agent": "zerodot",
      },
      access.headers,
    ),
    body: JSON.stringify(body),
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
    throw graphqlErrorOf(response.status, answer);
  }

  const record = asRecord(answer);
  if (!record) {
    throw new GraphqlError("GraphQL response must be a JSON object", response.status);
  }

  if (Array.isArray(record.errors) && record.errors.length > 0) {
    const first = asRecord(record.errors[0]);
    const message =
      typeof first?.message === "string" && first.message.trim() !== ""
        ? first.message.trim()
        : "Unknown GraphQL error";
    throw new GraphqlError(`GraphQL request returned errors. ${message}`, response.status);
  }

  return record;
}
