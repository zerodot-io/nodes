// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const GITLAB_TOKEN_CREDENTIAL = "gitlab.token";
export const GITLAB_API = "https://gitlab.com/api/v4";

/** The most items that "return all" collects. */
export const MAX_ITEMS = 5000;
const PER_PAGE = 100;

export type GitLabAccess = { token: string; baseUrl: string };

export function gitlabAccess(credential: Pick<ResolvedCredential, "type" | "data"> | null) {
  if (!credential || credential.type !== GITLAB_TOKEN_CREDENTIAL) {
    throw new Error("The node needs a GitLab credential");
  }
  const { accessToken, server } = credential.data;
  if (typeof accessToken !== "string" || accessToken === "") {
    throw new Error('The credential has no "accessToken"');
  }
  const base = typeof server === "string" && server !== "" ? server : GITLAB_API;
  return { token: accessToken, baseUrl: base.replace(/\/+$/, "") } satisfies GitLabAccess;
}

export type GitLabRequest = {
  method: string;
  /** Starts with `/`. */
  path: string;
  query?: Record<string, string | number | undefined>;
  body?: Record<string, unknown>;
};

type CallOptions = { signal: AbortSignal; timeoutMs: number };

const nextLink = (header: string | null): string | null =>
  header
    ?.split(",")
    .map((part) => /<([^>]+)>;\s*rel="next"/.exec(part)?.[1])
    .find(Boolean) ?? null;

async function send(access: GitLabAccess, url: URL, request: GitLabRequest, options: CallOptions) {
  if (url.origin !== new URL(access.baseUrl).origin) {
    throw new Error("GitLab sent a link to another host");
  }
  const response = await fetch(url, {
    method: request.method,
    headers: {
      "PRIVATE-TOKEN": access.token,
      accept: "application/json",
      "user-agent": "zerodot",
      ...(request.body ? { "content-type": "application/json" } : {}),
    },
    body: request.body ? JSON.stringify(request.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (!response.ok) {
    const answer = (await response.json().catch(() => null)) as {
      message?: unknown;
      error?: unknown;
    } | null;
    const detail =
      typeof answer?.message === "string"
        ? answer.message
        : typeof answer?.error === "string"
          ? answer.error
          : "no message";
    const hint =
      response.status === 404 || response.status === 403
        ? " Check the project path/ID and that the token may use this endpoint."
        : "";
    throw new Error(
      `GitLab ${request.method} ${request.path} failed (${response.status}): ${detail}.${hint}`,
    );
  }
  const data =
    response.status === 204 ? null : ((await response.json().catch(() => null)) as unknown);
  return { data, next: nextLink(response.headers.get("link")) };
}

function urlFor(access: GitLabAccess, request: GitLabRequest): URL {
  const base = access.baseUrl.replace(/\/+$/, "");
  const path = request.path.startsWith("/") ? request.path : `/${request.path}`;
  const url = new URL(`${base}${path}`);
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  return url;
}

export async function callGitLab(
  access: GitLabAccess,
  request: GitLabRequest,
  options: CallOptions,
): Promise<unknown> {
  return (await send(access, urlFor(access, request), request, options)).data;
}

export async function callGitLabList(
  access: GitLabAccess,
  request: GitLabRequest,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  let url: URL | null = urlFor(access, {
    ...request,
    query: { ...request.query, per_page: Math.min(PER_PAGE, wanted) },
  });
  while (url && items.length < wanted) {
    const page = await send(access, url, request, options);
    if (Array.isArray(page.data)) items.push(...page.data);
    url = page.next ? new URL(page.next) : null;
  }
  return items.slice(0, wanted);
}
