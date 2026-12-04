// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const ACTIVECAMPAIGN_CREDENTIAL = "activecampaign.api";
export const MAX_ITEMS = 5000;

export type ActiveCampaignAccess = { baseUrl: string; apiKey: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type ActiveCampaignRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Path after `/api/3`, for example `/contacts`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

export type ListSpec = {
  /** The key of the items in each page. */
  itemsKey: string;
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** Normalize the account URL and append `/api/3` exactly once. */
export function normalizeBaseUrl(apiUrl: string): string {
  let base = apiUrl.trim().replace(/\/+$/, "");
  if (base.toLowerCase().endsWith("/api/3")) base = base.slice(0, -"/api/3".length);
  if (base === "") throw new Error('The credential has no "apiUrl"');
  return `${base}/api/3`;
}

/** The access from an ActiveCampaign API credential. */
export function activecampaignAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): ActiveCampaignAccess {
  if (!credential || credential.type !== ACTIVECAMPAIGN_CREDENTIAL) {
    throw new Error("The node needs an ActiveCampaign API credential");
  }
  const apiUrl = text(credential.data.apiUrl);
  const apiKey = text(credential.data.apiKey);
  if (!apiUrl) throw new Error('The credential has no "apiUrl"');
  if (!apiKey) throw new Error('The credential has no "apiKey"');
  return { baseUrl: normalizeBaseUrl(apiUrl), apiKey };
}

/** An error from ActiveCampaign. The message never includes the API key. */
export class ActiveCampaignError extends Error {
  readonly status: number;
  readonly retryAfter: string | null;

  constructor(message: string, status: number, retryAfter: string | null = null) {
    super(message);
    this.name = "ActiveCampaignError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const HINTS: Record<number, string> = {
  401: "ActiveCampaign did not accept the API key. Check the credential",
  403: "ActiveCampaign denied this action. The API key may lack access",
  404: "ActiveCampaign could not find the requested resource. Check the IDs",
  422: "ActiveCampaign rejected the request. Check the field values",
  429: "ActiveCampaign rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null || Array.isArray(answer)) return undefined;
  const body = answer as Record<string, unknown>;
  for (const key of ["message", "error", "title", "detail"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  const errors = body.errors;
  if (Array.isArray(errors)) {
    const parts = errors
      .map((item) => {
        if (typeof item !== "object" || item === null) return undefined;
        const err = item as Record<string, unknown>;
        const title = typeof err.title === "string" ? err.title.trim() : "";
        const detail = typeof err.detail === "string" ? err.detail.trim() : "";
        const source =
          typeof err.source === "object" && err.source !== null
            ? (err.source as Record<string, unknown>).pointer
            : undefined;
        const pointer = typeof source === "string" && source.trim() !== "" ? ` (${source})` : "";
        const text = [title, detail].filter(Boolean).join(": ");
        return text ? `${text}${pointer}` : undefined;
      })
      .filter((item): item is string => item !== undefined);
    if (parts.length > 0) return parts.join("; ");
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function activecampaignErrorOf(
  label: string,
  status: number,
  answer: unknown,
  retryAfter: string | null = null,
): ActiveCampaignError {
  const parts = [`ActiveCampaign ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  if (status === 429 && retryAfter) parts.push(`Retry-After: ${retryAfter}`);
  return new ActiveCampaignError(parts.join(". "), status, retryAfter);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  baseUrl: string,
  path: string,
  query: ActiveCampaignRequest["query"] = {},
): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${baseUrl}${cleanPath}`);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON object, or `null` when the answer has no body. */
export async function callActiveCampaign(
  access: ActiveCampaignAccess,
  request: ActiveCampaignRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
    method: request.method,
    headers: {
      "Api-Token": access.apiKey,
      accept: "application/json",
      "user-agent": "zerodot",
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const retryAfter = response.headers.get("retry-after");
  const raw = response.status === 204 ? "" : await response.text();
  let answer: unknown = null;
  if (raw !== "") {
    try {
      answer = JSON.parse(raw);
    } catch {
      answer = null;
    }
  }

  if (!response.ok) {
    throw activecampaignErrorOf(
      `${request.method} ${request.path}`,
      response.status,
      answer,
      retryAfter,
    );
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}

const numberFrom = (value: unknown): number | undefined => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
};

/** A list. Reads pages until it has `limit` items, or all items when `limit` is null. */
export async function callActiveCampaignList(
  access: ActiveCampaignAccess,
  request: ActiveCampaignRequest,
  spec: ListSpec,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  let offset = numberFrom(request.query?.offset) ?? 0;
  const pageSize = Math.min(100, wanted);

  while (items.length < wanted) {
    const size = Math.min(pageSize, wanted - items.length);
    const page = await callActiveCampaign(
      access,
      {
        ...request,
        query: { ...request.query, limit: size, offset },
      },
      options,
    );
    const found = page?.[spec.itemsKey];
    if (!Array.isArray(found) || found.length === 0) break;
    items.push(...found);

    const meta =
      typeof page?.meta === "object" && page.meta !== null && !Array.isArray(page.meta)
        ? (page.meta as Record<string, unknown>)
        : undefined;
    const total = numberFrom(meta?.total);
    offset += found.length;
    if (total !== undefined) {
      if (offset >= total) break;
    } else if (found.length < size) {
      break;
    }
  }

  return items.slice(0, wanted);
}
