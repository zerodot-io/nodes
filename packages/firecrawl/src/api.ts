// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const FIRECRAWL_CREDENTIAL = "firecrawl.api";
export const FIRECRAWL_BASE_URL = "https://api.firecrawl.dev";

export type FirecrawlAccess = { apiKey: string; baseUrl: string };
export type CallOptions = {
  signal: AbortSignal;
  timeoutMs: number;
  /** Replaces the wait between retries and polls. For tests. */
  sleep?: (ms: number) => Promise<void>;
};

export type FirecrawlRequest = {
  method: "GET" | "POST";
  /** Path after the host, for example `/v2/scrape`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

const TRIES = 5;
const DEFAULT_POLL_INTERVAL_MS = 2_000;
const DEFAULT_POLL_TIMEOUT_MS = 120_000;
const MAX_POLL_ITERATIONS = 60;

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The API key and base URL from a credential. */
export function firecrawlAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): FirecrawlAccess {
  if (!credential || credential.type !== FIRECRAWL_CREDENTIAL) {
    throw new Error("The node needs a Firecrawl API credential");
  }
  const apiKey = text(credential.data.apiKey);
  if (!apiKey) throw new Error('The credential has no "apiKey"');
  const baseUrl = normalizeBaseUrl(text(credential.data.baseUrl) ?? FIRECRAWL_BASE_URL);
  return { apiKey, baseUrl };
}

/** Base URL without a trailing slash. */
export function normalizeBaseUrl(value: string): string {
  const url = new URL(value);
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

/** An error from Firecrawl. The message never includes the API key. */
export class FirecrawlError extends Error {
  readonly status: number | undefined;
  readonly code: string | undefined;
  readonly details: unknown;
  readonly jobId: string | undefined;

  constructor(message: string, status?: number, code?: string, details?: unknown, jobId?: string) {
    super(message);
    this.name = "FirecrawlError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.jobId = jobId;
  }
}

const HINTS: Record<number, string> = {
  400: "The request is not valid. Check the fields",
  401: "Firecrawl did not accept the API key",
  402: "The Firecrawl account has no credits for this request",
  403: "The API key cannot do this",
  404: "Firecrawl did not find the resource. Check the IDs and URL",
  429: "Firecrawl rate limit reached. Try again later",
  500: "Firecrawl had a server error. Try again later",
};

function detailOf(answer: unknown): {
  message?: string;
  code?: string;
  details?: unknown;
  jobId?: string;
} {
  if (!isObject(answer)) return {};
  const message = text(answer.error) ?? text(answer.message);
  const code = text(answer.code);
  const jobId = text(answer.jobId);
  return { message, code, details: answer.details, jobId };
}

/** The error for an answer with an error status or success:false. */
export function firecrawlErrorOf(
  label: string,
  status: number | undefined,
  answer: unknown,
): FirecrawlError {
  const { message, code, details, jobId } = detailOf(answer);
  const parts = [`Firecrawl ${label} failed${status === undefined ? "" : ` (${status})`}`];
  if (message) parts.push(message);
  if (status !== undefined) {
    const hint = HINTS[status];
    if (hint) parts.push(hint);
  }
  if (code) parts.push(`Error code ${code}`);
  if (jobId) parts.push(`Job ID ${jobId}`);
  return new FirecrawlError(parts.join(". "), status, code, details, jobId);
}

/** The full URL for a request path or a next URL. */
export function urlOf(access: FirecrawlAccess, request: FirecrawlRequest): URL {
  const base = new URL(`${access.baseUrl}/`);
  const path = request.path.startsWith("/") ? request.path : `/${request.path}`;
  const url = new URL(path.slice(1), base);
  // Keep the request on the configured origin.
  if (url.origin !== base.origin) {
    throw new Error("Firecrawl: the path is not valid");
  }
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url;
}

/** Waits. It stops with an error when the signal aborts. */
const defaultSleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });

const secondsOf = (header: string | null): number | undefined => {
  if (header === null || header.trim() === "") return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  const date = Date.parse(header);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, (date - Date.now()) / 1000);
};

async function readAnswer(response: Response): Promise<unknown> {
  const content = await response.text();
  if (content === "") return null;
  try {
    return JSON.parse(content);
  } catch {
    return content;
  }
}

/**
 * One call with 429 retries. Retry-After is respected. Other errors are returned to the caller.
 */
export async function callFirecrawl(
  access: FirecrawlAccess,
  request: FirecrawlRequest,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const sleep = options.sleep ?? ((ms: number) => defaultSleep(ms, options.signal));
  const url = urlOf(access, request);
  const label = `${request.method} ${request.path}`;

  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      method: request.method,
      headers: {
        authorization: `Bearer ${access.apiKey}`,
        accept: "application/json",
        ...(request.body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
      redirect: "error",
      signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
    });

    const answer = await readAnswer(response);
    if (response.status === 429 && attempt < TRIES - 1) {
      const waitSeconds = secondsOf(response.headers.get("retry-after"));
      const waitMs = Math.min(
        30_000,
        Math.max(
          waitSeconds === undefined ? 1_000 : 0,
          Math.ceil((waitSeconds ?? 2 ** attempt) * 1000),
        ),
      );
      await sleep(waitMs);
      continue;
    }

    if (!response.ok) throw firecrawlErrorOf(label, response.status, answer);

    if (isObject(answer)) {
      if (answer.success === false) throw firecrawlErrorOf(label, response.status, answer);
      return answer;
    }
    return answer === null ? {} : { value: answer };
  }
}

/** A GET request to an absolute URL on the same Firecrawl origin. Used for crawl next pages. */
export async function callFirecrawlUrl(
  access: FirecrawlAccess,
  nextUrl: string,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const base = new URL(`${access.baseUrl}/`);
  const url = new URL(nextUrl);
  if (url.origin !== base.origin) {
    throw new Error("Firecrawl: the next page URL is not on the configured Firecrawl host");
  }
  // urlOf adds the path of the base URL, so remove it here when the next URL already has it.
  const prefix = base.pathname.replace(/\/$/, "");
  const path = url.pathname.startsWith(`${prefix}/`)
    ? url.pathname.slice(prefix.length)
    : url.pathname;
  const request: FirecrawlRequest = { method: "GET", path: `${path}${url.search}` };
  return await callFirecrawl(access, request, options);
}

export type CrawlPollOptions = CallOptions & {
  pollIntervalMs?: number;
  pollTimeoutMs?: number;
  maxPollIterations?: number;
};

/**
 * Polls crawl status until completed/failed/cancelled, then follows `next` to collect all data.
 * The wait is capped by pollTimeoutMs and maxPollIterations.
 */
export async function pollCrawl(
  access: FirecrawlAccess,
  crawlId: string,
  options: CrawlPollOptions,
): Promise<Record<string, unknown>> {
  const sleep = options.sleep ?? ((ms: number) => defaultSleep(ms, options.signal));
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const pollTimeoutMs = options.pollTimeoutMs ?? DEFAULT_POLL_TIMEOUT_MS;
  const maxPollIterations = options.maxPollIterations ?? MAX_POLL_ITERATIONS;
  const startedAt = Date.now();
  let last: Record<string, unknown> | undefined;

  for (let i = 0; i < maxPollIterations; i++) {
    last = await callFirecrawl(
      access,
      { method: "GET", path: `/v2/crawl/${encodeURIComponent(crawlId)}` },
      options,
    );
    const status = text(last.status);
    if (status === "completed") {
      return await withAllCrawlData(access, last, options);
    }
    if (status === "failed" || status === "cancelled") {
      const full = await withAllCrawlData(access, last, options);
      throw firecrawlErrorOf(`GET /v2/crawl/${crawlId}`, undefined, {
        ...full,
        success: false,
        error: text(full.error) ?? `Crawl ${status}`,
      });
    }
    if (Date.now() - startedAt + pollIntervalMs > pollTimeoutMs) {
      throw new FirecrawlError(
        `Firecrawl crawl ${crawlId} did not finish within ${pollTimeoutMs}ms. Last status: ${status ?? "unknown"}`,
      );
    }
    await sleep(pollIntervalMs);
  }

  const status = last ? text(last.status) : undefined;
  throw new FirecrawlError(
    `Firecrawl crawl ${crawlId} did not finish after ${maxPollIterations} polls. Last status: ${status ?? "unknown"}`,
  );
}

/** Follows next URLs and merges data items into the crawl response. */
export async function withAllCrawlData(
  access: FirecrawlAccess,
  answer: Record<string, unknown>,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const data = Array.isArray(answer.data) ? [...answer.data] : [];
  let next = text(answer.next);
  let last = answer;
  let pages = 0;

  while (next) {
    pages += 1;
    if (pages > 50) {
      throw new FirecrawlError("Firecrawl crawl returned too many result pages");
    }
    const page = await callFirecrawlUrl(access, next, options);
    if (Array.isArray(page.data)) data.push(...page.data);
    last = page;
    next = text(page.next);
  }

  return { ...last, data, next: null };
}
