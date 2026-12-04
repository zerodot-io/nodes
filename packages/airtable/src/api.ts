// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const AIRTABLE_CREDENTIAL = "airtable.personalAccessToken";
export const AIRTABLE_BASE = "https://api.airtable.com/v0";

/** The most records "return all" collects. */
export const MAX_ITEMS = 5000;
const PAGE_SIZE = 100;

export type AirtableAccess = { accessToken: string };
export type CallOptions = {
  signal: AbortSignal;
  timeoutMs: number;
  /** How many times to try again after HTTP 429. The default is 3. */
  retries?: number;
};

export type QueryValue = string | number | boolean | string[] | undefined;
export type AirtableRequest = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** Path after the host, for example `/app123/Table`. */
  path: string;
  query?: Record<string, QueryValue>;
  body?: Record<string, unknown>;
};

const DEFAULT_RETRIES = 3;
/** The longest wait, in seconds, that one retry accepts. */
const MAX_RETRY_WAIT = 30;

const sleep = (ms: number, signal: AbortSignal) =>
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

/** The access token from a credential. */
export function airtableAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): AirtableAccess {
  if (!credential || credential.type !== AIRTABLE_CREDENTIAL) {
    throw new Error("The node needs an Airtable Personal Access Token credential");
  }
  const { accessToken } = credential.data;
  if (typeof accessToken !== "string" || accessToken.trim() === "") {
    throw new Error('The credential has no "accessToken"');
  }
  return { accessToken: accessToken.trim() };
}

/** An error from Airtable. The message never includes the access token. */
export class AirtableError extends Error {
  readonly status: number;
  readonly type: string | undefined;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, type?: string, retryAfter?: number) {
    super(message);
    this.name = "AirtableError";
    this.status = status;
    this.type = type;
    this.retryAfter = retryAfter;
  }
}

const HINTS: Record<number, string> = {
  401: "Airtable did not accept the access token. Check the token in Airtable",
  403: "Airtable denied this action. The token may lack access to this base or table",
  404: "Airtable could not find the requested resource. Check the base, table, and record IDs",
  422: "Airtable did not accept the request. Check the fields, formula, view, or record IDs",
  429: "Airtable rate limit reached. Try again later",
  503: "Airtable is temporarily unavailable. Try again later",
};

function detailOf(answer: unknown): { type?: string; message?: string } {
  if (typeof answer !== "object" || answer === null) return {};
  const body = answer as Record<string, unknown>;
  const error = body.error;
  if (typeof error === "string" && error.trim() !== "") {
    return { message: error.trim() };
  }
  if (typeof error === "object" && error !== null) {
    const err = error as Record<string, unknown>;
    const type =
      typeof err.type === "string" && err.type.trim() !== "" ? err.type.trim() : undefined;
    const message =
      typeof err.message === "string" && err.message.trim() !== "" ? err.message.trim() : undefined;
    return { type, message };
  }
  for (const key of ["message", "msg"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return { message: value.trim() };
  }
  return {};
}

/** The error for an answer with an error status. */
export function airtableErrorOf(
  label: string,
  status: number,
  answer: unknown,
  retryAfter?: number,
): AirtableError {
  const { type, message } = detailOf(answer);
  const parts = [`Airtable ${label} failed (${status})`];
  if (message) parts.push(message);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (type) parts.push(`Error type ${type}`);
  return new AirtableError(parts.join(". "), status, type, retryAfter);
}

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

/** The full URL, with query values. Empty values are left out. Arrays become repeated params. */
export function buildUrl(base: string, path: string, query: AirtableRequest["query"] = {}): string {
  const root = base.endsWith("/") ? base : `${base}/`;
  const url = new URL(path.replace(/^\//, ""), root);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item === "") continue;
        url.searchParams.append(key, item);
      }
      continue;
    }
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === "") return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * One call. HTTP 429 means a rate limit. The call waits for `Retry-After` or 30 seconds
 * and tries again, up to `options.retries` times (default 3).
 */
export async function callAirtable(
  access: AirtableAccess,
  request: AirtableRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const retries = options.retries ?? DEFAULT_RETRIES;
  for (let attempt = 0; ; attempt++) {
    try {
      return await callOnce(access, request, options);
    } catch (error) {
      if (!(error instanceof AirtableError) || error.status !== 429 || attempt >= retries) {
        throw error;
      }
      const wait = error.retryAfter ?? MAX_RETRY_WAIT;
      if (wait > MAX_RETRY_WAIT) throw error;
      await sleep(wait * 1000, options.signal);
    }
  }
}

async function callOnce(
  access: AirtableAccess,
  request: AirtableRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(AIRTABLE_BASE, request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.accessToken}`,
      accept: "application/json",
      "user-agent": "zerodot",
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const answer = await readBody(response);
  if (response.status === 429) {
    const retryAfter = retryAfterOf(response.headers.get("retry-after"));
    throw airtableErrorOf(`${request.method} ${request.path}`, 429, answer, retryAfter);
  }
  if (!response.ok) {
    throw airtableErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}

export type ListResult = {
  records: unknown[];
  offset?: string;
};

/** One list page. */
export async function callAirtableListPage(
  access: AirtableAccess,
  request: AirtableRequest,
  options: CallOptions,
): Promise<ListResult> {
  const page = await callAirtable(access, request, options);
  const records = Array.isArray(page?.records) ? page.records : [];
  const offset = typeof page?.offset === "string" && page.offset !== "" ? page.offset : undefined;
  return { records, offset };
}

/**
 * A list. Follows `offset` until it has `limit` records, or all records when `limit` is null.
 * `pageSize` is the records asked for per request, up to 100.
 */
export async function callAirtableList(
  access: AirtableAccess,
  request: AirtableRequest,
  limit: number | null,
  options: CallOptions,
  pageSize: number = PAGE_SIZE,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  let offset: string | undefined;
  while (items.length < wanted) {
    const size = Math.min(pageSize, PAGE_SIZE, wanted - items.length);
    const page = await callAirtableListPage(
      access,
      {
        ...request,
        query: {
          ...request.query,
          pageSize: size,
          ...(offset ? { offset } : {}),
        },
      },
      options,
    );
    items.push(...page.records);
    if (!page.offset) break;
    offset = page.offset;
  }
  return items.slice(0, wanted);
}
