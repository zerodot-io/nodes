// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const PIPEDRIVE_CREDENTIAL = "pipedrive.apiToken";
export const PIPEDRIVE_DEFAULT_BASE = "https://api.pipedrive.com";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
const MAX_RETRY_WAIT = 10;
const MAX_RETRIES = 3;

export type PipedriveAccess = { baseUrl: string; apiToken: string };
export type CallOptions = {
  signal: AbortSignal;
  timeoutMs: number;
  /** How many times to try again after HTTP 429. The default is 3. */
  retries?: number;
};

export type PipedriveRequest = {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** Path after the host, for example `/api/v2/deals`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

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

/** Normalizes the company domain to a Pipedrive API base URL. */
export function pipedriveBaseUrl(companyDomain: unknown): string {
  const value = text(companyDomain);
  if (!value) return PIPEDRIVE_DEFAULT_BASE;
  let host = value
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .trim();
  if (!host) return PIPEDRIVE_DEFAULT_BASE;
  if (!host.includes(".")) host = `${host}.pipedrive.com`;
  return `https://${host.toLowerCase()}`;
}

/** The access settings from a Pipedrive credential. */
export function pipedriveAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): PipedriveAccess {
  if (!credential || credential.type !== PIPEDRIVE_CREDENTIAL) {
    throw new Error("The node needs a Pipedrive API token credential");
  }
  const apiToken = text(credential.data.apiToken);
  if (!apiToken) throw new Error('The credential has no "apiToken"');
  return {
    apiToken,
    baseUrl: pipedriveBaseUrl(credential.data.companyDomain),
  };
}

/** An error from Pipedrive. The message never includes the API token. */
export class PipedriveError extends Error {
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "PipedriveError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const HINTS: Record<number, string> = {
  400: "Pipedrive rejected the request. Check the parameters",
  401: "Pipedrive did not accept the API token. Check the token in Pipedrive settings",
  403: "Pipedrive denied this action. The API token may lack access",
  404: "Pipedrive could not find the requested resource. Check the IDs",
  429: "Pipedrive rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  for (const key of ["error", "error_info", "message"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
    if (typeof value === "object" && value !== null) {
      const nested = value as Record<string, unknown>;
      const message = nested.message ?? nested.error;
      if (typeof message === "string" && message.trim() !== "") return message.trim();
    }
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function pipedriveErrorOf(
  label: string,
  status: number,
  answer: unknown,
  retryAfter?: number,
): PipedriveError {
  const parts = [`Pipedrive ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new PipedriveError(parts.join(". "), status, retryAfter);
}

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  baseUrl: string,
  path: string,
  query: PipedriveRequest["query"] = {},
): string {
  const url = new URL(path, baseUrl);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function readBody(response: Response): Promise<unknown> {
  const textBody = await response.text();
  if (textBody === "") return null;
  try {
    return JSON.parse(textBody);
  } catch {
    return null;
  }
}

function requestSignal(options: CallOptions): AbortSignal {
  return AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callPipedrive(
  access: PipedriveAccess,
  request: PipedriveRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const retries = options.retries ?? MAX_RETRIES;
  for (let attempt = 0; ; attempt++) {
    const hasBody = request.body !== undefined;
    const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
      method: request.method,
      headers: {
        "x-api-token": access.apiToken,
        accept: "application/json",
        "user-agent": "zerodot",
        ...(hasBody ? { "content-type": "application/json" } : {}),
      },
      ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
      redirect: "error",
      signal: requestSignal(options),
    });

    const answer = await readBody(response);
    if (response.status === 429) {
      const retryAfter = retryAfterOf(response.headers.get("retry-after"));
      const wait = Math.min(retryAfter ?? Math.min(2 ** attempt, MAX_RETRY_WAIT), MAX_RETRY_WAIT);
      if (attempt < retries) {
        await sleep(wait * 1000, options.signal);
        continue;
      }
      throw pipedriveErrorOf(`${request.method} ${request.path}`, 429, answer, retryAfter);
    }

    if (!response.ok) {
      throw pipedriveErrorOf(`${request.method} ${request.path}`, response.status, answer);
    }

    if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
      return answer as Record<string, unknown>;
    }
    return answer === null ? null : { value: answer };
  }
}

type PageInfo =
  | { kind: "cursor"; next: string | null }
  | { kind: "offset"; nextStart: number | null }
  | { kind: "none" };

function pageInfoOf(answer: Record<string, unknown> | null): PageInfo {
  const additional = answer?.additional_data;
  if (typeof additional !== "object" || additional === null) return { kind: "none" };
  const data = additional as Record<string, unknown>;

  const nextCursor = data.next_cursor;
  if (typeof nextCursor === "string" && nextCursor !== "") {
    return { kind: "cursor", next: nextCursor };
  }
  if (nextCursor === null && "next_cursor" in data) {
    return { kind: "cursor", next: null };
  }

  const pagination = data.pagination;
  if (typeof pagination === "object" && pagination !== null) {
    const page = pagination as Record<string, unknown>;
    const more = page.more_items_in_collection;
    const nextStart = page.next_start;
    if (more === true && typeof nextStart === "number" && Number.isFinite(nextStart)) {
      return { kind: "offset", nextStart };
    }
    if (more === false) return { kind: "offset", nextStart: null };
  }

  return { kind: "none" };
}

function itemsOf(answer: Record<string, unknown> | null): unknown[] {
  const data = answer?.data;
  if (Array.isArray(data)) return data;
  if (typeof data === "object" && data !== null) {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.items)) return obj.items;
    return [data];
  }
  return [];
}

/**
 * A list. Follows v2 cursor or v1 offset pagination until it has `limit` items,
 * or all items when `limit` is null.
 */
export async function callPipedriveList(
  access: PipedriveAccess,
  request: PipedriveRequest,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  const initialCursor = request.query?.cursor;
  let cursor: string | undefined =
    typeof initialCursor === "string" && initialCursor ? initialCursor : undefined;
  let start: number | undefined =
    typeof request.query?.start === "number" ? request.query.start : undefined;

  while (items.length < wanted) {
    const query: Record<string, string | number | boolean | undefined> = { ...request.query };
    if (cursor !== undefined) query.cursor = cursor;
    if (start !== undefined) query.start = start;
    const pageSize = Math.min(100, wanted - items.length);
    const requestedLimit = typeof query.limit === "number" ? query.limit : undefined;
    query.limit =
      limit === null ? pageSize : Math.min(requestedLimit ?? pageSize, wanted - items.length);

    const page = await callPipedrive(access, { ...request, query }, options);
    const found = itemsOf(page);
    if (found.length === 0) break;
    items.push(...found);

    const info = pageInfoOf(page);
    if (info.kind === "cursor") {
      if (!info.next) break;
      cursor = info.next;
      continue;
    }
    if (info.kind === "offset") {
      if (info.nextStart === null) break;
      start = info.nextStart;
      continue;
    }
    break;
  }

  return items.slice(0, wanted);
}
