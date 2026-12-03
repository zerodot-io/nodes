// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const CLICKUP_CREDENTIAL = "clickup.apiToken";
export const CLICKUP_BASE = "https://api.clickup.com";

export type ClickUpAccess = { apiToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type ClickUpRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Path after the host, for example `/api/v2/user`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The API token from a credential. */
export function clickupAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): ClickUpAccess {
  if (!credential || credential.type !== CLICKUP_CREDENTIAL) {
    throw new Error("The node needs a ClickUp API token credential");
  }
  const { apiToken } = credential.data;
  if (typeof apiToken !== "string" || apiToken.trim() === "") {
    throw new Error('The credential has no "apiToken"');
  }
  return { apiToken: apiToken.trim() };
}

/** An error from ClickUp. The message never includes the API token. */
export class ClickUpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ClickUpError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "ClickUp did not accept the API token. Check the token in ClickUp",
  403: "ClickUp denied this action. The API token may lack access to this workspace or resource",
  404: "ClickUp could not find the requested resource. Check the IDs",
  429: "ClickUp rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["err", "error", "ECODE", "detail", "message"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function clickupErrorOf(label: string, status: number, answer: unknown): ClickUpError {
  const parts = [`ClickUp ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new ClickUpError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: ClickUpRequest["query"] = {}): string {
  const url = new URL(path, CLICKUP_BASE);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callClickUp(
  access: ClickUpAccess,
  request: ClickUpRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(request.path, request.query), {
    method: request.method,
    headers: {
      authorization: access.apiToken,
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
    throw clickupErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
