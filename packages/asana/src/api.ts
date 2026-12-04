// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const ASANA_PAT_CREDENTIAL = "asana.pat";
export const ASANA_OAUTH2_CREDENTIAL = "asana.oauth2";
export const ASANA_BASE = "https://app.asana.com/api/1.0";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
const PAGE_SIZE = 100;
const MAX_RETRIES = 3;

export type AsanaAccess = { token: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type AsanaRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Path after /api/1.0, for example `/users/me`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  /** The request body. Write bodies are wrapped in `{ data: ... }` by the caller. */
  body?: Record<string, unknown>;
};

/** The Bearer token from a credential. */
export function asanaToken(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): AsanaAccess {
  if (
    !credential ||
    (credential.type !== ASANA_PAT_CREDENTIAL && credential.type !== ASANA_OAUTH2_CREDENTIAL)
  ) {
    throw new Error("The node needs an Asana credential");
  }
  if (credential.type === ASANA_OAUTH2_CREDENTIAL) {
    const { accessToken } = credential.data;
    if (typeof accessToken !== "string" || accessToken.trim() === "") {
      throw new Error("The Asana credential is not connected to an account yet");
    }
    return { token: accessToken.trim() };
  }
  const { apiToken } = credential.data;
  if (typeof apiToken !== "string" || apiToken.trim() === "") {
    throw new Error('The credential has no "apiToken"');
  }
  return { token: apiToken.trim() };
}

/** An error from Asana. The message never includes the token. */
export class AsanaError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AsanaError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Asana did not accept the token. Check the credential",
  403: "Asana denied this action. The token may lack access to this resource",
  404: "Asana could not find the requested resource. Check the IDs",
  429: "Asana rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  const errors = body.errors;
  if (Array.isArray(errors)) {
    const messages = errors
      .map((entry) => {
        if (typeof entry !== "object" || entry === null) return undefined;
        const message = (entry as Record<string, unknown>).message;
        return typeof message === "string" && message.trim() !== "" ? message.trim() : undefined;
      })
      .filter((message): message is string => message !== undefined);
    if (messages.length > 0) return messages.join("; ");
  }
  for (const key of ["message", "error"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function asanaErrorOf(label: string, status: number, answer: unknown): AsanaError {
  const parts = [`Asana ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new AsanaError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(path: string, query: AsanaRequest["query"] = {}): string {
  const base = ASANA_BASE.endsWith("/") ? ASANA_BASE : `${ASANA_BASE}/`;
  const url = new URL(path.replace(/^\/+/, ""), base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function retryAfterMs(response: Response): number | undefined {
  const value = response.headers.get("retry-after");
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, date - Date.now());
}

async function wait(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(
        signal.reason instanceof Error ? signal.reason : new Error("The operation was aborted"),
      );
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** One call. Returns the parsed JSON object, or `null` when the answer has no body. */
export async function callAsana(
  access: AsanaAccess,
  request: AsanaRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const url = buildUrl(request.path, request.query);

  for (let attempt = 0; ; attempt += 1) {
    const signal = AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
    const response = await fetch(url, {
      method: request.method,
      headers: {
        authorization: `Bearer ${access.token}`,
        accept: "application/json",
        "user-agent": "zerodot",
        ...(hasBody ? { "content-type": "application/json" } : {}),
      },
      ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
      redirect: "error",
      signal,
    });

    const text = await response.text();
    let answer: unknown = null;
    if (text !== "") {
      try {
        answer = JSON.parse(text);
      } catch {
        answer = null;
      }
    }

    if (response.status === 429 && attempt < MAX_RETRIES) {
      const delay = retryAfterMs(response) ?? 1000 * (attempt + 1);
      await wait(delay, options.signal);
      continue;
    }

    if (!response.ok) {
      throw asanaErrorOf(`${request.method} ${request.path}`, response.status, answer);
    }

    if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
      return answer as Record<string, unknown>;
    }
    return answer === null ? null : { value: answer };
  }
}

type AsanaPage = {
  data?: unknown;
  next_page?: { offset?: string | null } | null;
};

/** A list. Follows next_page.offset until it has `limit` items, or all items when `limit` is null. */
export async function callAsanaList(
  access: AsanaAccess,
  request: AsanaRequest,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  let offset: string | undefined;

  while (items.length < wanted) {
    const page = (await callAsana(
      access,
      {
        ...request,
        query: {
          ...request.query,
          limit: Math.min(PAGE_SIZE, wanted - items.length),
          ...(offset ? { offset } : {}),
        },
      },
      options,
    )) as AsanaPage | null;

    const data = page?.data;
    if (!Array.isArray(data)) throw new Error(`Asana sent no list for ${request.path}`);
    items.push(...data);

    const nextOffset = page?.next_page?.offset;
    if (typeof nextOffset !== "string" || nextOffset === "") break;
    offset = nextOffset;
  }

  return items.slice(0, wanted);
}
