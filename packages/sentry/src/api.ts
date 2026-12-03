// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const SENTRY_TOKEN_CREDENTIAL = "sentry.token";
export const SENTRY_API = "https://sentry.io";

export const MAX_ITEMS = 5000;
const PER_PAGE = 100;

export type SentryAccess = { token: string; baseUrl: string };

export function sentryAccess(credential: Pick<ResolvedCredential, "type" | "data"> | null) {
  if (!credential || credential.type !== SENTRY_TOKEN_CREDENTIAL) {
    throw new Error("The node needs a Sentry credential");
  }
  const { authToken, server } = credential.data;
  if (typeof authToken !== "string" || authToken === "") {
    throw new Error('The credential has no "authToken"');
  }
  const base = typeof server === "string" && server !== "" ? server : SENTRY_API;
  return { token: authToken, baseUrl: base.replace(/\/+$/, "") } satisfies SentryAccess;
}

export type SentryRequest = {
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
    .map((part) => {
      const match = /<([^>]+)>;\s*rel="next"/.exec(part);
      const results = /results="true"/.test(part);
      return match && results ? match[1] : undefined;
    })
    .find(Boolean) ?? null;

async function send(access: SentryAccess, url: URL, request: SentryRequest, options: CallOptions) {
  if (url.origin !== new URL(access.baseUrl).origin) {
    throw new Error("Sentry sent a link to another host");
  }
  const response = await fetch(url, {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.token}`,
      accept: "application/json",
      "user-agent": "zerodot",
      ...(request.body ? { "content-type": "application/json" } : {}),
    },
    body: request.body ? JSON.stringify(request.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (!response.ok) {
    const answer = (await response.json().catch(() => null)) as { detail?: unknown } | null;
    const detail = typeof answer?.detail === "string" ? answer.detail : "no message";
    const hint =
      response.status === 404 || response.status === 403
        ? " Check the organization, project, or issue ID and that the token may use this endpoint."
        : "";
    throw new Error(
      `Sentry ${request.method} ${request.path} failed (${response.status}): ${detail}.${hint}`,
    );
  }
  const data =
    response.status === 204 ? null : ((await response.json().catch(() => null)) as unknown);
  return { data, next: nextLink(response.headers.get("link")) };
}

function urlFor(access: SentryAccess, request: SentryRequest): URL {
  const base = access.baseUrl.replace(/\/+$/, "");
  const path = request.path.startsWith("/") ? request.path : `/${request.path}`;
  const url = new URL(`${base}${path}`);
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  return url;
}

export async function callSentry(
  access: SentryAccess,
  request: SentryRequest,
  options: CallOptions,
): Promise<unknown> {
  return (await send(access, urlFor(access, request), request, options)).data;
}

export async function callSentryList(
  access: SentryAccess,
  request: SentryRequest,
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
