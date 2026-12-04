// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const TODOIST_CREDENTIAL = "todoist.apiToken";
export const TODOIST_BASE = "https://api.todoist.com";

export type TodoistAccess = { apiToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type TodoistRequest = {
  method: "GET" | "POST" | "DELETE";
  /** Path after the host, for example `/api/v1/tasks`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The API token from a credential. */
export function todoistAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): TodoistAccess {
  if (!credential || credential.type !== TODOIST_CREDENTIAL) {
    throw new Error("The node needs a Todoist API token credential");
  }
  const { apiToken } = credential.data;
  if (typeof apiToken !== "string" || apiToken.trim() === "") {
    throw new Error('The credential has no "apiToken"');
  }
  return { apiToken: apiToken.trim() };
}

/** An error from Todoist. The message never includes the API token. */
export class TodoistError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "TodoistError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  400: "Check the request fields and IDs",
  401: "Todoist did not accept the API token. Check the token in Todoist",
  403: "Todoist denied this action. The API token may lack access to this resource",
  404: "Todoist could not find the requested resource. Check the IDs",
  429: "Todoist rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer === "string" && answer.trim() !== "") return answer.trim();
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["error", "error_tag", "message", "detail"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function todoistErrorOf(label: string, status: number, answer: unknown): TodoistError {
  const parts = [`Todoist ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new TodoistError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: TodoistRequest["query"] = {}): string {
  const url = new URL(path, TODOIST_BASE);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callTodoist(
  access: TodoistAccess,
  request: TodoistRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.apiToken}`,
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
      answer = text;
    }
  }

  if (!response.ok) {
    throw todoistErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (response.status === 204) return null;

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}
