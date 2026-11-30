// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const POSTHOG_CREDENTIAL = "posthog.apiKey";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;

export const REGIONS = {
  us: { app: "https://us.posthog.com", ingest: "https://us.i.posthog.com" },
  eu: { app: "https://eu.posthog.com", ingest: "https://eu.i.posthog.com" },
} as const;

export type PosthogAccess = {
  /** The host of the private REST API, without a trailing slash. */
  app: string;
  /** The host of the public ingestion endpoints, without a trailing slash. */
  ingest: string;
  personalApiKey: string;
  projectId: string;
  /** Only the public endpoints need it. */
  projectApiKey: string | undefined;
};
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const trimmed = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** The host text without a trailing slash. It must be an http or https address. */
function hostOf(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('The credential "host" is not a valid address');
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error('The credential "host" must start with https:// or http://');
  }
  return url.origin + url.pathname.replace(/\/+$/, "");
}

/** The hosts and the keys of a credential. */
export function posthogAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): PosthogAccess {
  if (!credential || credential.type !== POSTHOG_CREDENTIAL) {
    throw new Error("The node needs a PostHog credential");
  }
  const { data } = credential;
  const personalApiKey = trimmed(data.personalApiKey);
  if (personalApiKey === "") throw new Error('The credential has no "personalApiKey"');
  const projectId = trimmed(data.projectId);
  if (projectId === "") throw new Error('The credential has no "projectId"');
  const region = trimmed(data.region) || "us";
  let app: string;
  let ingest: string;
  if (region === "us" || region === "eu") {
    ({ app, ingest } = REGIONS[region]);
  } else if (region === "custom") {
    const host = trimmed(data.host);
    if (host === "") throw new Error('The credential has no "host"');
    app = hostOf(host);
    ingest = app;
  } else {
    throw new Error('The credential "region" must be us, eu, or custom');
  }
  return {
    app,
    ingest,
    personalApiKey,
    projectId,
    projectApiKey: trimmed(data.projectApiKey) || undefined,
  };
}

/** An error that PostHog gave. `code` is the PostHog error code, such as `not_found`. */
export class PosthogError extends Error {
  readonly code: string | undefined;
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, code?: string, retryAfter?: number) {
    super(message);
    this.name = "PosthogError";
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/** Short help for the errors that people see most. */
const HINTS: Record<number, string> = {
  401: "PostHog did not accept the personal API key. Check the key, or make a new one",
  403: "The key cannot do this action. Check the scopes of the personal API key",
  404: "PostHog did not find the resource in this project. Check the ID and the project ID",
  429: "PostHog limits the requests. Try again later",
};

type PosthogAnswer = { type?: string; code?: string; detail?: string; attr?: string | null };

/** The error for an answer with an error status. The text never has a key. */
export function posthogErrorOf(label: string, status: number, answer: unknown) {
  const body = typeof answer === "object" && answer !== null ? (answer as PosthogAnswer) : {};
  const parts = [`PostHog ${label} failed (${status})`];
  if (typeof body.detail === "string" && body.detail) {
    const attr = typeof body.attr === "string" && body.attr ? `${body.attr}: ` : "";
    parts.push(`${attr}${body.detail}`);
  }
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  const code = typeof body.code === "string" ? body.code : undefined;
  if (code !== undefined) parts.push(`Error code ${code}`);
  return new PosthogError(parts.join(". "), status, code);
}

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

export type Call = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /**
   * The path after the host, such as `/api/projects/1/cohorts/`.
   * Public endpoints use `/i/v0/e/`, `/batch/`, and `/flags/`.
   */
  path: string;
  /** `app` is the private REST API with a Bearer key. `ingest` is a public endpoint. */
  api: "app" | "ingest";
  /** The query of the address. Empty values are left out. */
  query?: Record<string, unknown>;
  /** A JSON body. */
  body?: Record<string, unknown>;
};

/** The query text. Empty values are left out. */
export function searchOf(query: Record<string, unknown> | undefined): URLSearchParams {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  return search;
}

/** One call with a JSON body. HTTP 429 means a rate limit. */
export async function callPosthog(
  access: PosthogAccess,
  call: Call,
  options: CallOptions,
): Promise<unknown> {
  const base = call.api === "app" ? access.app : access.ingest;
  const url = new URL(`${base}${call.path}`);
  for (const [key, value] of searchOf(call.query)) url.searchParams.append(key, value);
  const label = `${call.method} ${call.path}`;
  const hasBody = call.body !== undefined && call.method !== "GET" && call.method !== "DELETE";
  const response = await fetch(url, {
    method: call.method,
    headers: {
      ...(call.api === "app" ? { authorization: `Bearer ${access.personalApiKey}` } : {}),
      accept: "application/json",
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    body: hasBody ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (response.status === 429) {
    const retryAfter = retryAfterOf(response.headers.get("retry-after"));
    const wait = retryAfter === undefined ? "" : ` Try again in ${retryAfter} seconds`;
    throw new PosthogError(
      `PostHog ${label} failed (429). ${HINTS[429]}.${wait}`,
      429,
      "throttled",
      retryAfter,
    );
  }
  if (response.status === 204) return {};
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) throw posthogErrorOf(label, response.status, answer);
  return answer ?? {};
}

/**
 * How a list works:
 * - `paged`: pages with `limit` and `offset`, or with `cursor`. The answer has `results` and `next`.
 * - `all`: one call. The answer is a list, or has a list in `itemsKey`.
 */
export type ListSpec = { mode: "paged" | "all"; itemsKey?: string; pageMax?: number };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The list of an answer. */
function itemsOf(page: unknown, key: string): unknown[] {
  if (Array.isArray(page)) return page;
  const found = isRecord(page) ? page[key] : undefined;
  return Array.isArray(found) ? found : [];
}

/** A list. Collects `limit` items, or all items when `limit` is null. */
export async function callPosthogList(
  access: PosthogAccess,
  call: Call,
  spec: ListSpec,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const key = spec.itemsKey ?? "results";
  if (spec.mode === "all") {
    return itemsOf(await callPosthog(access, call, options), key).slice(0, wanted);
  }

  const pageMax = spec.pageMax ?? 100;
  const items: unknown[] = [];
  let offset = 0;
  let cursor: string | undefined;
  while (items.length < wanted) {
    const page = await callPosthog(
      access,
      {
        ...call,
        query: {
          ...call.query,
          limit: Math.min(pageMax, wanted - items.length),
          offset: cursor === undefined && offset > 0 ? offset : undefined,
          cursor,
        },
      },
      options,
    );
    const found = itemsOf(page, key);
    items.push(...found);
    // The `next` address says how to go on. The node never calls the address itself.
    const next = isRecord(page) && typeof page.next === "string" ? page.next : undefined;
    if (next === undefined || found.length === 0) break;
    let nextUrl: URL;
    try {
      nextUrl = new URL(next);
    } catch {
      break;
    }
    const nextCursor = nextUrl.searchParams.get("cursor");
    if (nextCursor !== null) {
      if (nextCursor === cursor) break;
      cursor = nextCursor;
    } else {
      offset += found.length;
    }
  }
  return items.slice(0, wanted);
}
