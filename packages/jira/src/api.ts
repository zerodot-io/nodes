// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const JIRA_API_TOKEN_CREDENTIAL = "jira.apiToken";
export const JIRA_OAUTH2_CREDENTIAL = "jira.oauth2";
export const JIRA_API_VERSION = "/rest/api/3";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
const PER_PAGE = 100;
const MAX_ATTEMPTS = 5;
const RETRY_BASE_MS = 1_000;

export type JiraAccess = {
  baseUrl: string;
  headers: Record<string, string>;
};

export type JiraRequest = {
  method: string;
  /** Starts with `/`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
  /** Classic pagination: the list is in this key of the answer. */
  itemsKey?: string;
  /** Token pagination for /search/jql. */
  pageToken?: boolean;
};

type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** Normalize a Jira site to its host, such as `acme.atlassian.net`. */
export function normalizeDomain(value: string): string {
  const raw = value.trim();
  if (!raw) throw new Error('The credential has no "domain"');
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let host: string;
  try {
    host = new URL(withScheme).hostname.toLowerCase();
  } catch {
    throw new Error(`"${raw}" is not a valid Jira domain`);
  }
  if (!host) throw new Error(`"${raw}" is not a valid Jira domain`);
  return host.includes(".") ? host : `${host}.atlassian.net`;
}

/** The API base URL for a Jira credential. */
export function buildBaseUrl(credential: Pick<ResolvedCredential, "type" | "data">): string {
  if (credential.type === JIRA_API_TOKEN_CREDENTIAL) {
    const domain = normalizeDomain(text(credential.data.domain) ?? "");
    return `https://${domain}${JIRA_API_VERSION}`;
  }
  if (credential.type === JIRA_OAUTH2_CREDENTIAL) {
    const cloudId = text(credential.data.cloudId);
    if (!cloudId) {
      throw new Error(
        'The Jira OAuth2 credential needs a "cloudId". Connect the account and set the Jira cloud ID.',
      );
    }
    return `https://api.atlassian.com/ex/jira/${encodeURIComponent(cloudId)}${JIRA_API_VERSION}`;
  }
  throw new Error("The node needs a Jira credential");
}

const basic = (email: string, token: string) =>
  `Basic ${Buffer.from(`${email}:${token}`, "utf8").toString("base64")}`;

/** The base URL and auth headers of a Jira credential. */
export function jiraAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): JiraAccess {
  if (
    !credential ||
    (credential.type !== JIRA_API_TOKEN_CREDENTIAL && credential.type !== JIRA_OAUTH2_CREDENTIAL)
  ) {
    throw new Error("The node needs a Jira credential");
  }

  const baseUrl = buildBaseUrl(credential);

  if (credential.type === JIRA_API_TOKEN_CREDENTIAL) {
    const email = text(credential.data.email);
    const token = text(credential.data.apiToken);
    if (!email) throw new Error('The credential has no "email"');
    if (!token) throw new Error('The credential has no "apiToken"');
    return {
      baseUrl,
      headers: {
        authorization: basic(email, token),
        accept: "application/json",
        "user-agent": "zerodot",
      },
    };
  }

  const token = text(credential.data.accessToken);
  if (!token) throw new Error("The Jira credential is not connected to an account yet");
  return {
    baseUrl,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      "user-agent": "zerodot",
    },
  };
}

type JiraErrorBody = {
  errorMessages?: unknown;
  errors?: unknown;
  message?: unknown;
  status?: unknown;
};

const listMessages = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim() !== "");
};

const mapMessages = (value: unknown): string[] => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
  return Object.entries(value as Record<string, unknown>)
    .map(([key, item]) =>
      typeof item === "string" && item.trim() !== "" ? `${key}: ${item}` : null,
    )
    .filter((item): item is string => item !== null);
};

export function jiraErrorMessage(status: number, body: unknown): string {
  const data = (typeof body === "object" && body !== null ? body : {}) as JiraErrorBody;
  const messages = [...listMessages(data.errorMessages), ...mapMessages(data.errors)];
  if (typeof data.message === "string" && data.message.trim() !== "") messages.push(data.message);
  const detail = messages.length > 0 ? messages.join("; ") : "no message";
  const hint =
    status === 401
      ? " Check the Jira credential."
      : status === 403
        ? " Check that the account may use this Jira resource."
        : status === 404
          ? " Check the Jira site, project, issue, or ID."
          : status === 429
            ? " Jira rate limited the request."
            : "";
  return `Jira request failed (${status}): ${detail}.${hint}`;
}

const delayMs = (response: Response, attempt: number): number | null => {
  if (response.status !== 429 || attempt >= MAX_ATTEMPTS - 1) return null;
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1_000, 60_000);
    const at = Date.parse(retryAfter);
    if (Number.isFinite(at)) return Math.min(Math.max(at - Date.now(), 0), 60_000);
  }
  return RETRY_BASE_MS * 2 ** attempt;
};

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });

async function send(access: JiraAccess, url: URL, request: JiraRequest, options: CallOptions) {
  if (url.origin !== new URL(access.baseUrl).origin) {
    throw new Error("Jira sent a link to another host");
  }

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const signal = AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
    const response = await fetch(url, {
      method: request.method,
      headers: {
        ...access.headers,
        ...(request.body ? { "content-type": "application/json" } : {}),
      },
      body: request.body ? JSON.stringify(request.body) : undefined,
      redirect: "error",
      signal,
    });

    if (response.status === 429) {
      const ms = delayMs(response, attempt);
      if (ms !== null) {
        await response.arrayBuffer().catch(() => undefined);
        await wait(ms, options.signal);
        continue;
      }
    }

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(jiraErrorMessage(response.status, body));
    }

    if (response.status === 204) return null;
    const bodyText = await response.text();
    if (bodyText.trim() === "") return null;
    try {
      return JSON.parse(bodyText) as unknown;
    } catch {
      throw new Error(
        `Jira request failed (${response.status}): the answer is not JSON. Check the Jira site and URL.`,
      );
    }
  }

  throw new Error("Jira request failed (429): rate limited.");
}

function urlFor(access: JiraAccess, request: JiraRequest): URL {
  const url = new URL(`${access.baseUrl}${request.path}`);
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  return url;
}

/** One call. A 204 answer gives null. */
export async function callJira(
  access: JiraAccess,
  request: JiraRequest,
  options: CallOptions,
): Promise<unknown> {
  return await send(access, urlFor(access, request), request, options);
}

type ClassicPage = {
  values?: unknown;
  startAt?: unknown;
  total?: unknown;
  isLast?: unknown;
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/** The page size to ask for: the user's Max Results, at most PER_PAGE, and no more than still wanted. */
const pageSizeFor = (request: JiraRequest, remaining: number): number => {
  const userPage = Number(request.query?.maxResults);
  const cap = Number.isFinite(userPage) && userPage >= 1 ? Math.min(userPage, PER_PAGE) : PER_PAGE;
  return Math.min(cap, remaining);
};

/** Classic startAt/maxResults pagination. */
export async function callJiraList(
  access: JiraAccess,
  request: JiraRequest,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  let startAt = Number(request.query?.startAt ?? 0);
  if (!Number.isFinite(startAt) || startAt < 0) startAt = 0;

  while (items.length < wanted) {
    const pageSize = pageSizeFor(request, wanted - items.length);
    const data = (await send(
      access,
      urlFor(access, {
        ...request,
        query: { ...request.query, startAt, maxResults: pageSize },
      }),
      request,
      options,
    )) as ClassicPage | unknown[] | null;

    const page = asRecord(data);
    const found = Array.isArray(data)
      ? data
      : request.itemsKey && page && Array.isArray(page[request.itemsKey])
        ? (page[request.itemsKey] as unknown[])
        : page && Array.isArray(page.values)
          ? (page.values as unknown[])
          : [];
    items.push(...found);

    if (Array.isArray(data)) break;
    if (found.length === 0) break;

    const total = typeof page?.total === "number" ? page.total : undefined;
    startAt += found.length;
    if (page?.isLast === true) break;
    if (total !== undefined && startAt >= total) break;
  }

  return items.slice(0, wanted);
}

type TokenPage = {
  issues?: unknown;
  isLast?: unknown;
  nextPageToken?: unknown;
};

/** Enhanced JQL token pagination (/rest/api/3/search/jql). */
export async function callJiraTokenList(
  access: JiraAccess,
  request: JiraRequest,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  let nextPageToken = text(request.query?.nextPageToken);

  while (items.length < wanted) {
    const pageSize = pageSizeFor(request, wanted - items.length);
    const data = (await send(
      access,
      urlFor(access, {
        ...request,
        query: {
          ...request.query,
          maxResults: pageSize,
          nextPageToken,
        },
      }),
      request,
      options,
    )) as TokenPage | null;
    const page = asRecord(data);
    const found = page && Array.isArray(page.issues) ? (page.issues as unknown[]) : [];
    items.push(...found);

    const token = text(page?.nextPageToken);
    if (page?.isLast === true || !token || found.length === 0) break;
    nextPageToken = token;
  }

  return items.slice(0, wanted);
}

/** Minimal ADF document for plain text. */
export function textToAdf(textValue: string): Record<string, unknown> {
  const lines = textValue.split(/\r?\n/);
  const content = lines.map((line) =>
    line === ""
      ? { type: "paragraph" }
      : {
          type: "paragraph",
          content: [{ type: "text", text: line }],
        },
  );
  return {
    type: "doc",
    version: 1,
    content: content.length > 0 ? content : [{ type: "paragraph" }],
  };
}

/** Accept plain text or a raw ADF object. */
export function toAdf(value: unknown): Record<string, unknown> | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") {
    if (value.trim() === "") return undefined;
    return textToAdf(value);
  }
  if (typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (record.type === "doc") return record;
  }
  throw new Error("Expected plain text or an ADF document object");
}
