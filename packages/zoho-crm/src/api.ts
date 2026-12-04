// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const ZOHO_CRM_CREDENTIAL = "zoho-crm.oauth2";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** Zoho CRM allows at most 200 records per page. */
export const PAGE_MAX = 200;

export const ZOHO_REGIONS = ["us", "au", "eu", "in", "cn", "jp", "sa", "ca"] as const;
export type ZohoRegion = (typeof ZOHO_REGIONS)[number];

export const REGION_LABELS: Record<ZohoRegion, string> = {
  us: "United States",
  au: "Australia",
  eu: "Europe",
  in: "India",
  cn: "China",
  jp: "Japan",
  sa: "Saudi Arabia",
  ca: "Canada",
};

const ACCOUNTS_DOMAINS: Record<ZohoRegion, string> = {
  us: "accounts.zoho.com",
  au: "accounts.zoho.com.au",
  eu: "accounts.zoho.eu",
  in: "accounts.zoho.in",
  cn: "accounts.zoho.com.cn",
  jp: "accounts.zoho.jp",
  sa: "accounts.zoho.sa",
  ca: "accounts.zohocloud.ca",
};

const API_DOMAINS: Record<ZohoRegion, string> = {
  us: "https://www.zohoapis.com",
  au: "https://www.zohoapis.com.au",
  eu: "https://www.zohoapis.eu",
  in: "https://www.zohoapis.in",
  cn: "https://www.zohoapis.com.cn",
  jp: "https://www.zohoapis.jp",
  sa: "https://www.zohoapis.sa",
  ca: "https://www.zohoapis.ca",
};

export const accountsDomain = (region: ZohoRegion): string => ACCOUNTS_DOMAINS[region];
export const defaultApiDomain = (region: ZohoRegion): string => API_DOMAINS[region];

export type ZohoAccess = { token: string; apiDomain: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

export function zohoRegion(value: unknown): ZohoRegion {
  return ZOHO_REGIONS.includes(value as ZohoRegion) ? (value as ZohoRegion) : "us";
}

/** The access of an OAuth2 credential. Never expose the token in errors. */
export function zohoAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): ZohoAccess {
  if (!credential || credential.type !== ZOHO_CRM_CREDENTIAL) {
    throw new Error("The node needs a Zoho CRM OAuth2 credential");
  }
  const token = text(credential.data.accessToken);
  if (!token) throw new Error("The Zoho CRM credential is not connected to an account yet");
  const region = zohoRegion(credential.data.region);
  const apiDomain = (text(credential.data.apiDomain) ?? defaultApiDomain(region)).replace(
    /\/+$/,
    "",
  );
  return { token, apiDomain };
}

export class ZohoCrmError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ZohoCrmError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  400: "Check the request fields and IDs",
  401: "Zoho CRM did not accept the credential",
  403: "The credential does not have the scope for this call",
  404: "Zoho CRM did not find the resource. Check the IDs",
  429: "Zoho CRM limits the requests. Try again later",
};

type ZohoAnswer = {
  code?: unknown;
  message?: unknown;
  details?: unknown;
  status?: unknown;
  data?: unknown;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const detailText = (details: unknown): string | undefined => {
  if (!isRecord(details)) return undefined;
  const parts = Object.entries(details)
    .filter(
      ([, value]) =>
        typeof value === "string" || typeof value === "number" || typeof value === "boolean",
    )
    .map(([key, value]) => `${key}: ${String(value)}`);
  return parts.length > 0 ? parts.join(", ") : undefined;
};

/** The error for an answer with an error status. The text never has the credential. */
export function zohoErrorOf(label: string, status: number, answer: unknown): ZohoCrmError {
  const parts = [`Zoho CRM ${label} failed (${status})`];
  if (isRecord(answer)) {
    const body = answer as ZohoAnswer;
    if (typeof body.message === "string" && body.message) parts.push(body.message);
    if (typeof body.code === "string" && body.code) parts.push(`code: ${body.code}`);
    const details = detailText(body.details);
    if (details) parts.push(details);
  }
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new ZohoCrmError(parts.join(". "), status);
}

export type QueryValue = string | number | boolean | undefined;
export type Call = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  query?: Record<string, QueryValue>;
  body?: unknown;
};

/** One call. A 204 answer, and an empty body, give `null`. */
export async function callZoho(
  access: ZohoAccess,
  call: Call,
  options: CallOptions,
): Promise<unknown> {
  const url = new URL(`${access.apiDomain}${call.path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  const label = `${call.method} ${call.path}`;
  const response = await fetch(url, {
    method: call.method,
    headers: {
      accept: "application/json",
      authorization: `Zoho-oauthtoken ${access.token}`,
      ...(call.body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: call.body !== undefined ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  const raw = response.status === 204 ? "" : await response.text();
  let answer: unknown = null;
  if (raw !== "") {
    try {
      answer = JSON.parse(raw);
    } catch {
      answer = null;
    }
  }
  if (!response.ok) throw zohoErrorOf(label, response.status, answer);
  return answer;
}

export type ListInfo = {
  more_records?: boolean;
  next_page_token?: string;
  page?: number;
  per_page?: number;
};

const listInfo = (answer: unknown): ListInfo | undefined => {
  if (!isRecord(answer)) return undefined;
  const info = answer.info;
  return isRecord(info) ? (info as ListInfo) : undefined;
};

const listData = (answer: unknown): unknown[] | undefined => {
  if (!isRecord(answer)) return undefined;
  const data = answer.data;
  return Array.isArray(data) ? data : undefined;
};

/**
 * A list. Reads pages until it has `limit` items, or all items when `limit` is null.
 * Uses `page_token` when Zoho provides it, otherwise increments `page`.
 */
export async function callZohoList(
  access: ZohoAccess,
  call: Call,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  let page = 1;
  let pageToken: string | undefined;
  while (items.length < wanted) {
    const perPage = Math.min(PAGE_MAX, wanted - items.length);
    const query: Record<string, QueryValue> = { ...call.query, per_page: perPage };
    if (pageToken) query.page_token = pageToken;
    else query.page = page;
    const answer = await callZoho(access, { ...call, query }, options);
    const found = listData(answer);
    if (!found || found.length === 0) break;
    items.push(...found);
    const info = listInfo(answer);
    if (!info?.more_records) break;
    if (typeof info.next_page_token === "string" && info.next_page_token) {
      pageToken = info.next_page_token;
    } else {
      pageToken = undefined;
      page += 1;
    }
  }
  return items.slice(0, wanted);
}

/** Per-record result from Zoho create/update/delete responses. */
export type ZohoRecordResult = {
  code?: unknown;
  message?: unknown;
  details?: unknown;
  status?: unknown;
  data?: unknown;
};

export function recordResults(answer: unknown): ZohoRecordResult[] {
  if (!isRecord(answer) || !Array.isArray(answer.data)) return [];
  return answer.data.filter(isRecord) as ZohoRecordResult[];
}

export function recordError(result: ZohoRecordResult): string {
  const parts: string[] = [];
  if (typeof result.message === "string" && result.message) parts.push(result.message);
  if (typeof result.code === "string" && result.code) parts.push(`code: ${result.code}`);
  const details = detailText(result.details);
  if (details) parts.push(details);
  return parts.join(". ") || "Zoho CRM reported a record error";
}

export function isSuccessRecord(result: ZohoRecordResult): boolean {
  return result.status === "success" || result.code === "SUCCESS";
}
