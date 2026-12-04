// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const ZENDESK_CREDENTIAL = "zendesk.apiToken";

export type ZendeskAccess = { subdomain: string; email: string; apiToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type ZendeskRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Path after the host, for example `/api/v2/tickets.json`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

export type ZendeskPage = {
  items: unknown[];
  hasMore: boolean;
  afterCursor?: string;
  nextPage?: string;
};

/** The Zendesk access from a credential. */
export function zendeskAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): ZendeskAccess {
  if (!credential || credential.type !== ZENDESK_CREDENTIAL) {
    throw new Error("The node needs a Zendesk API token credential");
  }
  const { subdomain, email, apiToken } = credential.data;
  if (typeof subdomain !== "string" || subdomain.trim() === "") {
    throw new Error('The credential has no "subdomain"');
  }
  if (typeof email !== "string" || email.trim() === "") {
    throw new Error('The credential has no "email"');
  }
  if (typeof apiToken !== "string" || apiToken.trim() === "") {
    throw new Error('The credential has no "apiToken"');
  }
  return {
    subdomain: normalizeSubdomain(subdomain),
    email: email.trim(),
    apiToken: apiToken.trim(),
  };
}

/** Normalizes a Zendesk subdomain or host to the subdomain name. */
export function normalizeSubdomain(value: string): string {
  let subdomain = value.trim().toLowerCase();
  subdomain = subdomain.replace(/^https?:\/\//, "");
  subdomain = subdomain.replace(/\.zendesk\.com.*$/, "");
  subdomain = subdomain.replace(/[/?#].*$/, "");
  subdomain = subdomain.replace(/\.+$/, "");
  if (subdomain === "" || /[^a-z0-9-]/.test(subdomain)) {
    throw new Error('The credential "subdomain" must be a Zendesk subdomain like "mycompany"');
  }
  return subdomain;
}

/** The base URL for a subdomain. */
export function baseUrl(subdomain: string): string {
  return `https://${normalizeSubdomain(subdomain)}.zendesk.com`;
}

/** An error from Zendesk. The message never includes the API token. */
export class ZendeskError extends Error {
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "ZendeskError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const HINTS: Record<number, string> = {
  401: "Zendesk did not accept the credentials. Check the subdomain, email, and API token",
  403: "Zendesk denied this action. The account may lack access to this resource",
  404: "Zendesk could not find the requested resource. Check the IDs",
  422: "Zendesk rejected the request. Check the field values",
  429: "Zendesk rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["description", "error", "message"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }

  const errors = body.errors;
  if (Array.isArray(errors)) {
    const parts = errors
      .map((entry) => {
        if (typeof entry === "string") return entry.trim();
        if (typeof entry === "object" && entry !== null) {
          const record = entry as Record<string, unknown>;
          const message = record.message ?? record.title ?? record.error;
          if (typeof message === "string" && message.trim() !== "") return message.trim();
        }
        return "";
      })
      .filter(Boolean);
    if (parts.length > 0) return parts.join("; ");
  }

  if (typeof errors === "object" && errors !== null && !Array.isArray(errors)) {
    const parts = Object.entries(errors as Record<string, unknown>)
      .map(([key, value]) => {
        if (typeof value === "string" && value.trim() !== "") return `${key}: ${value.trim()}`;
        if (Array.isArray(value)) {
          const messages = value.filter(
            (item): item is string => typeof item === "string" && item.trim() !== "",
          );
          if (messages.length > 0) return `${key}: ${messages.join(", ")}`;
        }
        if (typeof value === "object" && value !== null) {
          const record = value as Record<string, unknown>;
          const description = record.description ?? record.message;
          if (typeof description === "string" && description.trim() !== "") {
            return `${key}: ${description.trim()}`;
          }
        }
        return "";
      })
      .filter(Boolean);
    if (parts.length > 0) return parts.join("; ");
  }

  const details = body.details;
  if (typeof details === "object" && details !== null && !Array.isArray(details)) {
    const parts = Object.entries(details as Record<string, unknown>)
      .map(([key, value]) => {
        if (typeof value === "object" && value !== null) {
          const record = value as Record<string, unknown>;
          const description = record.description ?? record.error;
          if (Array.isArray(description)) {
            const messages = description.filter((item): item is string => typeof item === "string");
            if (messages.length > 0) return `${key}: ${messages.join(", ")}`;
          }
          if (typeof description === "string" && description.trim() !== "") {
            return `${key}: ${description.trim()}`;
          }
        }
        return "";
      })
      .filter(Boolean);
    if (parts.length > 0) return parts.join("; ");
  }

  return undefined;
}

const retryAfterOf = (header: string | null): number | undefined => {
  if (header === null) return undefined;
  const value = Number(header);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
};

/** The error for an answer with an error status. */
export function zendeskErrorOf(
  label: string,
  status: number,
  answer: unknown,
  retryAfter?: number,
): ZendeskError {
  const parts = [`Zendesk ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (retryAfter !== undefined) parts.push(`Try again in ${retryAfter} seconds`);
  return new ZendeskError(parts.join(". "), status, retryAfter);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  access: Pick<ZendeskAccess, "subdomain">,
  path: string,
  query: ZendeskRequest["query"] = {},
): string {
  const url = new URL(path, baseUrl(access.subdomain));
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function authHeader(access: ZendeskAccess): string {
  const token = Buffer.from(`${access.email}/token:${access.apiToken}`).toString("base64");
  return `Basic ${token}`;
}

async function parseAnswer(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === "") return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function asObject(answer: unknown): Record<string, unknown> | null {
  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return null;
}

/**
 * Sends one request to a full URL and returns the parsed answer. A 429 with a Retry-After of
 * 10 seconds or less is retried once. Every request that goes through here uses the retry.
 */
async function send(
  access: ZendeskAccess,
  url: string,
  method: ZendeskRequest["method"],
  body: ZendeskRequest["body"],
  options: CallOptions,
  label: string,
): Promise<unknown> {
  const hasBody = body !== undefined;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch(url, {
      method,
      headers: {
        authorization: authHeader(access),
        accept: "application/json",
        "user-agent": "zerodot",
        ...(hasBody ? { "content-type": "application/json" } : {}),
      },
      ...(hasBody ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
    });

    const answer = await parseAnswer(response);

    if (!response.ok) {
      const retryAfter = retryAfterOf(response.headers.get("retry-after"));
      if (
        response.status === 429 &&
        attempt === 0 &&
        retryAfter !== undefined &&
        retryAfter <= 10
      ) {
        await sleep(retryAfter * 1000, options.signal);
        continue;
      }
      throw zendeskErrorOf(label, response.status, answer, retryAfter);
    }

    return answer;
  }

  throw new ZendeskError(`Zendesk ${label} failed (429)`, 429);
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callZendesk(
  access: ZendeskAccess,
  request: ZendeskRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const answer = await send(
    access,
    buildUrl(access, request.path, request.query),
    request.method,
    request.body,
    options,
    `${request.method} ${request.path}`,
  );
  const object = asObject(answer);
  if (object) return object;
  return answer === null ? null : { value: answer };
}

/**
 * A next-page URL from Zendesk is used only when it is https on this account's subdomain.
 * The auth header is never sent to another host.
 */
function accountUrl(access: ZendeskAccess, value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new ZendeskError("Zendesk returned a next page URL that is not valid", 200);
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.hostname !== `${access.subdomain}.zendesk.com` ||
    parsed.port !== ""
  ) {
    throw new ZendeskError(
      "Zendesk returned a next page URL for another host. The node did not follow it",
      200,
    );
  }
  return parsed.toString();
}

async function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(signal.reason instanceof Error ? signal.reason : new Error("Aborted"));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** Reads one cursor-paginated or offset-paginated list page. */
export async function readPage(
  access: ZendeskAccess,
  request: ZendeskRequest,
  key: string,
  options: CallOptions,
): Promise<ZendeskPage> {
  const answer = await callZendesk(access, request, options);
  const object = answer ?? {};
  const items = object[key];
  if (!Array.isArray(items)) {
    throw new ZendeskError(
      `Zendesk ${request.method} ${request.path} failed: answer has no "${key}" list`,
      200,
    );
  }

  const meta = asObject(object.meta);
  const links = asObject(object.links);
  const afterCursor =
    typeof meta?.after_cursor === "string" && meta.after_cursor !== ""
      ? meta.after_cursor
      : undefined;
  const hasMore = meta?.has_more === true && afterCursor !== undefined;
  const nextPage =
    typeof links?.next === "string" && links.next !== ""
      ? links.next
      : typeof object.next_page === "string" && object.next_page !== ""
        ? object.next_page
        : undefined;

  return { items, hasMore, afterCursor, nextPage };
}

/** Collects cursor-paginated list items. Falls back to next_page when cursor metadata is absent. */
export async function collectCursor(
  access: ZendeskAccess,
  path: string,
  key: string,
  query: ZendeskRequest["query"],
  options: CallOptions,
  limit: number | null,
): Promise<unknown[]> {
  const wanted = limit ?? Number.POSITIVE_INFINITY;
  const items: unknown[] = [];
  let afterCursor: string | undefined;
  let nextPage: string | undefined;
  let pageSize = Math.min(100, wanted);

  while (items.length < wanted) {
    const page = nextPage
      ? await readPageFromUrl(access, nextPage, key, options)
      : await readPage(
          access,
          {
            method: "GET",
            path,
            query: {
              ...query,
              "page[size]": Math.min(100, wanted - items.length, pageSize),
              ...(afterCursor ? { "page[after]": afterCursor } : {}),
            },
          },
          key,
          options,
        );
    items.push(...page.items);
    if (page.items.length === 0) break;
    if (page.hasMore && page.afterCursor) {
      afterCursor = page.afterCursor;
      nextPage = undefined;
      pageSize = 100;
      continue;
    }
    if (page.nextPage && page.nextPage !== nextPage) {
      nextPage = page.nextPage;
      afterCursor = undefined;
      continue;
    }
    break;
  }

  return limit === null ? items : items.slice(0, limit);
}

async function readPageFromUrl(
  access: ZendeskAccess,
  url: string,
  key: string,
  options: CallOptions,
): Promise<ZendeskPage> {
  const answer = await send(
    access,
    accountUrl(access, url),
    "GET",
    undefined,
    options,
    "GET next page",
  );
  const object = asObject(answer) ?? {};
  const items = object[key];
  if (!Array.isArray(items)) {
    throw new ZendeskError(`Zendesk GET next page failed: answer has no "${key}" list`, 200);
  }
  const meta = asObject(object.meta);
  const links = asObject(object.links);
  const afterCursor =
    typeof meta?.after_cursor === "string" && meta.after_cursor !== ""
      ? meta.after_cursor
      : undefined;
  const hasMore = meta?.has_more === true && afterCursor !== undefined;
  const next =
    typeof links?.next === "string" && links.next !== ""
      ? links.next
      : typeof object.next_page === "string" && object.next_page !== ""
        ? object.next_page
        : undefined;
  return { items, hasMore, afterCursor, nextPage: next };
}

/** Collects offset-paginated search results by following next_page. */
export async function collectSearch(
  access: ZendeskAccess,
  request: ZendeskRequest,
  key: string,
  options: CallOptions,
  limit: number | null,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? 1000, 1000);
  const items: unknown[] = [];
  let next: string | undefined = buildUrl(access, request.path, {
    ...request.query,
    per_page: Math.min(100, wanted),
  });

  while (next && items.length < wanted) {
    const answer = await send(
      access,
      accountUrl(access, next),
      "GET",
      undefined,
      options,
      `GET ${request.path}`,
    );
    const object = asObject(answer) ?? {};
    const results = object[key];
    if (!Array.isArray(results)) {
      throw new ZendeskError(
        `Zendesk GET ${request.path} failed: answer has no "${key}" list`,
        200,
      );
    }
    items.push(...results);
    const nextPage = object.next_page;
    next = typeof nextPage === "string" && nextPage !== "" ? nextPage : undefined;
    if (results.length === 0) break;
  }

  return items.slice(0, wanted);
}
