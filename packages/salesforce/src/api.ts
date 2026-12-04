// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const SALESFORCE_OAUTH2_CREDENTIAL = "salesforce.oauth2";
export const DEFAULT_API_VERSION = "60.0";

export type SalesforceAccess = {
  token: string;
  instanceUrl: string;
  apiVersion: string;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type SalesforceRequest = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** Absolute path starting with `/`, such as `/services/data/v60.0/sobjects/Account`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
  /** What the call does, for error text. */
  action: string;
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const MISSING_INSTANCE_URL =
  'Salesforce needs an "instanceUrl". Set the Instance URL field of the credential';

/** Trim a trailing slash so URL joins are predictable. The token is only sent over https. */
function normalizeInstanceUrl(value: string): string {
  if (!/^https:\/\//i.test(value)) {
    throw new Error('The Salesforce "instanceUrl" must start with https://');
  }
  return value.replace(/\/+$/, "");
}

/** Resolve the Salesforce instance URL from credential data. */
export function resolveInstanceUrl(
  credential: Pick<ResolvedCredential, "data"> | null | undefined,
): string {
  const data = credential?.data;
  if (!isObject(data)) {
    throw new Error(MISSING_INSTANCE_URL);
  }
  const instanceUrl =
    text(data.instanceUrl) ??
    text(data.instance_url) ??
    text((data as Record<string, unknown>).instanceURL);
  if (!instanceUrl) {
    throw new Error(MISSING_INSTANCE_URL);
  }
  return normalizeInstanceUrl(instanceUrl);
}

/** The OAuth2 access token from a Salesforce credential. */
export async function salesforceToken(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
  _options: CallOptions,
): Promise<string> {
  if (credential?.type !== SALESFORCE_OAUTH2_CREDENTIAL) {
    throw new Error("The node needs a Salesforce OAuth2 credential");
  }
  const token = text(credential.data.accessToken);
  if (!token) {
    throw new Error("The Salesforce credential is not connected to an account yet");
  }
  return token;
}

/** Resolve access details from a credential. */
export function salesforceAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
  apiVersion = DEFAULT_API_VERSION,
): SalesforceAccess {
  if (credential?.type !== SALESFORCE_OAUTH2_CREDENTIAL) {
    throw new Error("The node needs a Salesforce OAuth2 credential");
  }
  const token = text(credential.data.accessToken);
  if (!token) {
    throw new Error("The Salesforce credential is not connected to an account yet");
  }
  return {
    token,
    instanceUrl: resolveInstanceUrl(credential),
    apiVersion: text(apiVersion) ?? DEFAULT_API_VERSION,
  };
}

/** An error from Salesforce. The message never includes the access token. */
export class SalesforceError extends Error {
  readonly status: number;
  readonly errorCode?: string;

  constructor(message: string, status: number, errorCode?: string) {
    super(message);
    this.name = "SalesforceError";
    this.status = status;
    this.errorCode = errorCode;
  }
}

const HINTS: Record<number, string> = {
  401: "Connect the Salesforce credential again",
  403: "Check the Salesforce user permissions and scopes",
  404: "Check the record ID, object name, or path",
  429: "Salesforce rate limit reached. Try again later",
};

function detailOf(answer: unknown): { message?: string; errorCode?: string } {
  if (Array.isArray(answer)) {
    const parts = answer
      .filter(isObject)
      .map((item) => {
        const message = text(item.message);
        const errorCode = text(item.errorCode);
        const fields = Array.isArray(item.fields)
          ? item.fields.filter((f): f is string => typeof f === "string" && f !== "")
          : [];
        const suffix = fields.length > 0 ? ` [fields: ${fields.join(", ")}]` : "";
        return message ? `${errorCode ? `${errorCode}: ` : ""}${message}${suffix}` : errorCode;
      })
      .filter((part): part is string => Boolean(part));
    const first = answer.find(isObject);
    return {
      message: parts.length > 0 ? parts.join("; ") : undefined,
      errorCode: text(first?.errorCode),
    };
  }
  if (isObject(answer)) {
    return {
      message: text(answer.message) ?? text(answer.error_description) ?? text(answer.error),
      errorCode: text(answer.errorCode) ?? text(answer.error),
    };
  }
  return {};
}

/** The error for an answer with an error status. */
export function salesforceErrorOf(
  action: string,
  status: number,
  answer: unknown,
): SalesforceError {
  const detail = detailOf(answer);
  const parts = [`Salesforce could not ${action} (${status})`];
  if (detail.message) parts.push(detail.message);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new SalesforceError(parts.join(". "), status, detail.errorCode);
}

/** Build a full Salesforce URL. */
export function buildUrl(
  instanceUrl: string,
  path: string,
  query: SalesforceRequest["query"] = {},
): string {
  const base = normalizeInstanceUrl(instanceUrl);
  const url = new URL(path.startsWith("/") ? path : `/${path}`, `${base}/`);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One Salesforce REST API call. Returns JSON, or `null` for 204/no body. */
export async function callSalesforce(
  access: SalesforceAccess,
  request: SalesforceRequest,
  options: CallOptions,
): Promise<unknown> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.instanceUrl, request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.token}`,
      accept: "application/json",
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  if (response.status === 204) return null;

  const raw = await response.text();
  let answer: unknown = null;
  if (raw !== "") {
    try {
      answer = JSON.parse(raw);
    } catch {
      answer = raw;
    }
  }

  if (!response.ok) {
    throw salesforceErrorOf(request.action, response.status, answer);
  }

  return answer;
}

/** Run a SOQL query and follow nextRecordsUrl until done. */
export async function querySalesforce(
  access: SalesforceAccess,
  soql: string,
  options: CallOptions & { limit?: number | null },
): Promise<unknown[]> {
  const limit = options.limit ?? null;
  let path = `/services/data/v${access.apiVersion}/query`;
  let query: Record<string, string | number | boolean | undefined> | undefined = { q: soql };
  const records: unknown[] = [];

  for (;;) {
    const answer = await callSalesforce(
      access,
      { method: "GET", path, query, action: "run the query" },
      options,
    );
    const body = isObject(answer) ? answer : {};
    const page = Array.isArray(body.records) ? body.records : [];
    for (const record of page) {
      records.push(record);
      if (limit !== null && records.length >= limit) return records;
    }
    const done = body.done === true;
    const next = text(body.nextRecordsUrl);
    if (done || !next) return records;
    path = next;
    query = undefined;
  }
}
