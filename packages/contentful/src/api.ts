// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const CONTENTFUL_DELIVERY_CREDENTIAL = "contentful.deliveryApi";
export const CONTENTFUL_MANAGEMENT_CREDENTIAL = "contentful.managementApi";

/** The type of the body that the Management API wants. */
export const CMA_CONTENT_TYPE = "application/vnd.contentful.management.v1+json";

export const REGIONS = ["us", "eu"] as const;
export type Region = (typeof REGIONS)[number];
export type Source = "delivery" | "preview" | "management";

/** The host of each API for each data region. */
export const HOSTS = {
  delivery: { us: "cdn.contentful.com", eu: "cdn.eu.contentful.com" },
  preview: { us: "preview.contentful.com", eu: "preview.eu.contentful.com" },
  management: { us: "api.contentful.com", eu: "api.eu.contentful.com" },
  upload: { us: "upload.contentful.com", eu: "upload.eu.contentful.com" },
} as const;

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** The most items that Contentful gives in one page (Delivery, Preview, and Management API). */
export const PAGE_SIZE = 1000;

export type ContentfulAccess = {
  source: Source;
  token: string;
  region: Region;
  /** The space ID of the credential, if it has one. */
  spaceId?: string;
  /** The signing secret of webhook requests. The trigger needs it. */
  signingSecret?: string;
};
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

const regionOf = (value: unknown): Region => (value === "eu" ? "eu" : "us");

/**
 * The token, the region, and the other settings of a credential. The Delivery and Preview APIs
 * use the delivery credential (the preview API needs the preview token). The Management API
 * uses the management credential.
 */
export function contentfulAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
  source: Source,
): ContentfulAccess {
  const wanted =
    source === "management" ? CONTENTFUL_MANAGEMENT_CREDENTIAL : CONTENTFUL_DELIVERY_CREDENTIAL;
  if (!credential || credential.type !== wanted) {
    throw new Error(
      source === "management"
        ? "The Management API needs a Contentful management credential"
        : "The Delivery and Preview APIs need a Contentful delivery credential",
    );
  }
  const field = source === "management" ? "accessToken" : "deliveryToken";
  const key = source === "preview" ? "previewToken" : field;
  const token = text(credential.data[key]);
  if (!token) throw new Error(`The credential has no "${key}"`);
  return {
    source,
    token,
    region: regionOf(credential.data.region),
    spaceId: text(credential.data.spaceId),
    signingSecret: text(credential.data.webhookSigningSecret),
  };
}

/** An error that Contentful gave. `retryAfter` is in seconds. */
export class ContentfulError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly requestId: string | undefined;
  readonly retryAfter: number | undefined;

  constructor(
    message: string,
    status: number,
    code?: string,
    requestId?: string,
    retryAfter?: number,
  ) {
    super(message);
    this.name = "ContentfulError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.retryAfter = retryAfter;
  }
}

/** Short help for the errors that people see most. */
const HINTS: Record<number, string> = {
  400: "The request is not valid. Check the fields and the search parameters",
  401: "Contentful did not accept the access token",
  403: "The token cannot do this. Check the role of the token and the space",
  404: "Contentful did not find the resource. Check the IDs, the space, and the environment",
  409: "The version is old. Get the item again and use its current version",
  422: "Contentful did not accept the content. Check the fields and the content type",
  429: "Contentful limits the requests. Try again later",
};

type ErrorDetail = { name?: unknown; details?: unknown; path?: unknown };
type ContentfulAnswer = Record<string, unknown> & {
  sys?: { id?: unknown };
  message?: unknown;
  requestId?: unknown;
  details?: unknown;
};

/** The text of one item of `details.errors`. */
function detailText(detail: ErrorDetail): string | undefined {
  const name = typeof detail.name === "string" ? detail.name : undefined;
  const info = typeof detail.details === "string" ? detail.details : undefined;
  const path = Array.isArray(detail.path) ? detail.path.join(".") : undefined;
  const parts = [name, info].filter(Boolean).join(": ");
  if (!parts) return undefined;
  return path ? `${parts} (${path})` : parts;
}

/** The error for an answer with an error status. The text never has the token. */
export function contentfulErrorOf(label: string, status: number, answer: ContentfulAnswer | null) {
  const parts = [`Contentful ${label} failed (${status})`];
  if (typeof answer?.message === "string" && answer.message) parts.push(answer.message);
  const details = answer?.details;
  if (typeof details === "object" && details !== null) {
    const errors = (details as { errors?: unknown }).errors;
    if (Array.isArray(errors)) {
      for (const detail of errors as ErrorDetail[]) {
        const line = detailText(detail);
        if (line) parts.push(line);
      }
    }
  }
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  const code = typeof answer?.sys?.id === "string" ? answer.sys.id : undefined;
  if (code) parts.push(`Error code ${code}`);
  const requestId = typeof answer?.requestId === "string" ? answer.requestId : undefined;
  if (requestId) parts.push(`Request ID ${requestId}`);
  return new ContentfulError(parts.join(". "), status, code, requestId);
}

export type QueryValue = string | number | boolean | undefined;
export type Query = Record<string, QueryValue>;

export type Call = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Starts with `/`, for example `/spaces/abc/environments/master/entries`. */
  path: string;
  query?: Query;
  /** A JSON body. The Management API wants the content type of {@link CMA_CONTENT_TYPE}. */
  body?: Record<string, unknown>;
  /** Extra headers, such as X-Contentful-Version. */
  headers?: Record<string, string>;
  /** The bytes of a file. Only the upload call has them. */
  bytes?: Uint8Array<ArrayBuffer>;
  /** Use the upload host. */
  upload?: true;
};

/** The address of a call. Empty values are left out. */
export function urlOf(access: Pick<ContentfulAccess, "source" | "region">, call: Call): URL {
  const host = call.upload ? HOSTS.upload[access.region] : HOSTS[access.source][access.region];
  const url = new URL(`https://${host}${call.path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url;
}

/** Seconds from a header. */
const secondsOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && header.trim() !== "" && Number.isFinite(seconds) && seconds >= 0
    ? seconds
    : undefined;
};

/**
 * One call. A 204 answer has no body. HTTP 429 means a rate limit. The header
 * X-Contentful-RateLimit-Reset says how many seconds to wait.
 */
export async function callContentful(
  access: ContentfulAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const url = urlOf(access, call);
  const label = `${call.method} ${call.path.split("/").filter(Boolean).slice(-1)[0] ?? ""}`;
  const hasBody = call.body !== undefined || call.bytes !== undefined;
  const contentType = call.bytes ? "application/octet-stream" : CMA_CONTENT_TYPE;
  const response = await fetch(url, {
    method: call.method,
    headers: {
      authorization: `Bearer ${access.token}`,
      accept: "application/json",
      ...(hasBody ? { "content-type": contentType } : {}),
      ...call.headers,
    },
    body: call.bytes ? new Blob([call.bytes]) : call.body ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (response.status === 429) {
    const wait = secondsOf(response.headers.get("x-contentful-ratelimit-reset"));
    const note = wait === undefined ? "" : ` Try again in ${Math.ceil(wait)} seconds`;
    throw new ContentfulError(
      `Contentful ${label} failed (429). ${HINTS[429]}.${note}`,
      429,
      "RateLimitExceeded",
      undefined,
      wait,
    );
  }
  if (response.status === 204) return {};
  const answer = (await response.json().catch(() => null)) as ContentfulAnswer | null;
  if (!response.ok) throw contentfulErrorOf(label, response.status, answer);
  return answer ?? {};
}

/**
 * A list. Contentful pages with `skip` and `limit`, and the answer has `total`. This follows
 * the pages until it has `limit` items, or all items when `limit` is null.
 */
export async function callContentfulList(
  access: ContentfulAccess,
  call: Call,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  const start = Number(call.query?.skip ?? 0) || 0;
  while (items.length < wanted) {
    const answer: Record<string, unknown> = await callContentful(
      access,
      {
        ...call,
        query: {
          ...call.query,
          skip: start + items.length,
          limit: Math.min(PAGE_SIZE, wanted - items.length),
        },
      },
      options,
    );
    const found = answer.items;
    if (!Array.isArray(found) || found.length === 0) break;
    items.push(...found);
    const total = typeof answer.total === "number" ? answer.total : undefined;
    if (total !== undefined && start + items.length >= total) break;
  }
  return items.slice(0, wanted);
}

export type SyncResult = {
  items: unknown[];
  /** The token for the next sync. If `hasMore` is true, it continues this sync. */
  syncToken: string | null;
  hasMore: boolean;
};

const tokenOf = (address: unknown): string | null => {
  if (typeof address !== "string") return null;
  try {
    return new URL(address).searchParams.get("sync_token");
  } catch {
    return null;
  }
};

/**
 * A sync. Contentful answers with pages. A page has `nextPageUrl`, and the last page has
 * `nextSyncUrl`. This follows the pages until the end, or until it has `MAX_ITEMS` items. In that
 * case `hasMore` is true, and the token continues the sync.
 */
export async function callSync(
  access: ContentfulAccess,
  first: Call,
  options: CallOptions,
): Promise<SyncResult> {
  const items: unknown[] = [];
  let call = first;
  for (;;) {
    const answer = await callContentful(access, call, options);
    if (Array.isArray(answer.items)) items.push(...answer.items);
    const pageToken = tokenOf(answer.nextPageUrl);
    if (!pageToken) return { items, syncToken: tokenOf(answer.nextSyncUrl), hasMore: false };
    if (items.length >= MAX_ITEMS) return { items, syncToken: pageToken, hasMore: true };
    call = { method: "GET", path: first.path, query: { sync_token: pageToken } };
  }
}
