// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const GITEA_CREDENTIAL = "gitea.api";

export type GiteaAccess = { baseUrl: string; accessToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type GiteaRequest = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Path after the API base, for example `/repos/owner/repo/issues`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

const BASE_URL_HINT = "Check that the Base URL ends with /api/v1";

/** The base URL and access token from a credential. */
export function giteaAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): GiteaAccess {
  if (!credential || credential.type !== GITEA_CREDENTIAL) {
    throw new Error("The node needs a Gitea credential");
  }
  const { baseUrl, accessToken } = credential.data;
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
    throw new Error('The credential has no "baseUrl"');
  }
  if (typeof accessToken !== "string" || accessToken.trim() === "") {
    throw new Error('The credential has no "accessToken"');
  }
  return {
    baseUrl: baseUrl.trim().replace(/\/+$/, ""),
    accessToken: accessToken.trim(),
  };
}

/** An error from Gitea. The message never includes the access token. */
export class GiteaError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GiteaError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Gitea did not accept the access token. Check the token in Gitea",
  403: "Gitea denied this action. The access token may lack access to this resource",
  404: "Gitea could not find the requested resource. Check the owner, repository, or IDs",
  409: "Gitea rejected the request because of a conflict. Check the repository or issue state",
  422: "Gitea rejected the request. Check the provided fields",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["message", "error", "detail"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function giteaErrorOf(label: string, status: number, answer: unknown): GiteaError {
  const parts = [`Gitea ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new GiteaError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  access: GiteaAccess,
  path: string,
  query: GiteaRequest["query"] = {},
): string {
  const base = access.baseUrl.endsWith("/") ? access.baseUrl : `${access.baseUrl}/`;
  const relative = path.startsWith("/") ? path.slice(1) : path;
  const url = new URL(relative, base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON value, or `null` when the answer has no body. */
export async function callGitea(
  access: GiteaAccess,
  request: GiteaRequest,
  options: CallOptions,
): Promise<unknown> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access, request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `token ${access.accessToken}`,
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
      if (response.ok) {
        throw new GiteaError(
          `Gitea ${request.method} ${request.path} returned a response that is not JSON. ${BASE_URL_HINT}`,
          response.status,
        );
      }
      answer = null;
    }
  }

  if (!response.ok) {
    const error = giteaErrorOf(`${request.method} ${request.path}`, response.status, answer);
    if (response.status === 404 && !access.baseUrl.endsWith("/api/v1")) {
      throw new GiteaError(`${error.message}. ${BASE_URL_HINT}`, response.status);
    }
    throw error;
  }

  return answer;
}
