// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const TRELLO_CREDENTIAL = "trello.apiKeyToken";
export const TRELLO_BASE = "https://api.trello.com";

export type TrelloAccess = { apiKey: string; apiToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type TrelloRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Path after the host, for example `/1/members/me`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The API key and token from a credential. */
export function trelloAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): TrelloAccess {
  if (!credential || credential.type !== TRELLO_CREDENTIAL) {
    throw new Error("The node needs a Trello API key and token credential");
  }
  const { apiKey, apiToken } = credential.data;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  if (typeof apiToken !== "string" || apiToken.trim() === "") {
    throw new Error('The credential has no "apiToken"');
  }
  return { apiKey: apiKey.trim(), apiToken: apiToken.trim() };
}

/** An error from Trello. The message never includes the API key or token. */
export class TrelloError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "TrelloError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Trello did not accept the API key or token. Check the credential in Trello",
  403: "Trello denied this action. The API token may lack access to this board or resource",
  404: "Trello could not find the requested resource. Check the IDs",
  429: "Trello rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer === "string" && answer.trim() !== "") return answer.trim();
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["message", "error", "detail"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function trelloErrorOf(label: string, status: number, answer: unknown): TrelloError {
  const parts = [`Trello ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new TrelloError(parts.join(". "), status);
}

/** The Authorization header with the API key and token. Trello documents this form. */
export function authorizationOf(access: TrelloAccess): string {
  return `OAuth oauth_consumer_key="${access.apiKey}", oauth_token="${access.apiToken}"`;
}

/** The full URL with the query values. Empty values are left out. The auth is in the header. */
export function buildUrl(path: string, query: TrelloRequest["query"] = {}): string {
  const url = new URL(path, TRELLO_BASE);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callTrello(
  access: TrelloAccess,
  request: TrelloRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(request.path, request.query), {
    method: request.method,
    headers: {
      accept: "application/json",
      authorization: authorizationOf(access),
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
      answer = text;
    }
  }

  if (!response.ok) {
    throw trelloErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
