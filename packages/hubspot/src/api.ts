// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const HUBSPOT_TOKEN_CREDENTIAL = "hubspot.appToken";
export const HUBSPOT_OAUTH2_CREDENTIAL = "hubspot.oauth2";
export const HUBSPOT_DEVELOPER_CREDENTIAL = "hubspot.developerApi";

export const HUBSPOT_API = "https://api.hubapi.com";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;

/** How a call proves who it is. A developer API key goes in the query as `hapikey`. */
export type HubspotAccess = { kind: "bearer"; token: string } | { kind: "hapikey"; key: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The access of a service key credential or an OAuth2 credential. */
export function hubspotAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): HubspotAccess {
  if (credential?.type === HUBSPOT_TOKEN_CREDENTIAL) {
    const token = text(credential.data.appToken);
    if (!token) throw new Error('The credential has no "appToken"');
    return { kind: "bearer", token };
  }
  if (credential?.type === HUBSPOT_OAUTH2_CREDENTIAL) {
    const token = text(credential.data.accessToken);
    if (!token) throw new Error("The HubSpot credential is not connected to an account yet");
    return { kind: "bearer", token };
  }
  throw new Error("The node needs a HubSpot service key or a HubSpot OAuth2 credential");
}

export type DeveloperAccess = { appId: string; apiKey: string; clientSecret: string };

/** The developer API credential of an app. The trigger uses it. */
export function developerAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): DeveloperAccess {
  if (!credential || credential.type !== HUBSPOT_DEVELOPER_CREDENTIAL) {
    throw new Error("The trigger needs a HubSpot developer API credential");
  }
  const appId = text(credential.data.appId);
  const apiKey = text(credential.data.apiKey);
  const clientSecret = text(credential.data.clientSecret);
  if (!appId) throw new Error('The credential has no "appId"');
  if (!apiKey) throw new Error('The credential has no "apiKey"');
  if (!clientSecret) throw new Error('The credential has no "clientSecret"');
  return { appId, apiKey, clientSecret };
}

export class HubspotError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "HubspotError";
    this.status = status;
  }
}

/** Short help for the statuses that people see most. */
const HINTS: Record<number, string> = {
  401: "HubSpot did not accept the credential",
  403: "The credential has not the scope for this call",
  404: "HubSpot did not find the resource. Check the IDs",
  429: "HubSpot limits the requests. Try again later",
};

type Answer = { message?: string; status?: string; category?: string; errors?: unknown };

/** The error for an answer with an error status. The text never has the credential. */
export function hubspotErrorOf(label: string, status: number, answer: unknown): HubspotError {
  const parts = [`HubSpot ${label} failed (${status})`];
  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    const body = answer as Answer;
    if (typeof body.message === "string" && body.message) parts.push(body.message);
  }
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new HubspotError(parts.join(". "), status);
}

export type QueryValue = string | number | boolean | readonly string[] | undefined;

export type Call = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** The path after the host, for example `/crm/v3/objects/contacts/search`. */
  path: string;
  /** A list value gives the key many times, such as `property=a&property=b`. */
  query?: Record<string, QueryValue>;
  body?: unknown;
};

/** One call. A 204 answer, and an empty body, give `null`. */
export async function callHubspot(
  access: HubspotAccess,
  call: Call,
  options: CallOptions,
): Promise<unknown> {
  const url = new URL(`${HUBSPOT_API}${call.path}`);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    if (typeof value === "object") {
      for (const item of value) url.searchParams.append(key, item);
    } else {
      url.searchParams.set(key, String(value));
    }
  }
  if (access.kind === "hapikey") url.searchParams.set("hapikey", access.key);
  const label = `${call.method} ${call.path.split("?")[0]?.split("/").slice(1, 3).join("/") ?? ""}`;
  const response = await fetch(url, {
    method: call.method,
    headers: {
      accept: "application/json",
      ...(access.kind === "bearer" ? { authorization: `Bearer ${access.token}` } : {}),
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
  if (!response.ok) throw hubspotErrorOf(label, response.status, answer);
  return answer;
}

/** How a list endpoint pages. */
export type ListSpec = {
  /** The key of the items in each page. */
  itemsKey: string;
  /** The query or body key for the page size, and the most that HubSpot allows. */
  sizeParam: string;
  pageMax: number;
  /** Where the page size and the cursors go. Search calls use the body. */
  place: "query" | "body";
  /**
   * The cursors. Each one is sent as `param`, with the value of `from` in the last answer.
   * `from` is a key of the answer, or a path with dots.
   */
  cursors: { param: string; from: string }[];
  /** How the answer says that there are more pages. */
  more: "flag" | "paging";
  /** The most items that the endpoint gives in all. The search API stops at 10000. */
  maxResults?: number;
};

const readPath = (value: unknown, path: string): unknown => {
  let node: unknown = value;
  for (const key of path.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return node;
};

const isEmpty = (value: unknown): boolean =>
  value === undefined || value === null || value === "" || value === false;

/**
 * A list. Reads pages until it has `limit` items, or all items when `limit` is null.
 * The page size is never more than the limit of the endpoint.
 */
export async function callHubspotList(
  access: HubspotAccess,
  call: Call,
  spec: ListSpec,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  // A search can give 10000 results. Other lists stop at MAX_ITEMS.
  const hardCap = spec.maxResults ?? MAX_ITEMS;
  const wanted = Math.min(limit ?? hardCap, hardCap);
  const items: unknown[] = [];
  const cursor: Record<string, unknown> = {};
  while (items.length < wanted) {
    // The search API gives no result past the 10000th. A request with a later cursor fails.
    const cap = spec.maxResults ?? Number.POSITIVE_INFINITY;
    if (items.length >= cap) break;
    const size = Math.min(spec.pageMax, wanted - items.length, cap - items.length);
    const query: Record<string, QueryValue> = { ...call.query };
    const body: Record<string, unknown> | undefined =
      call.body !== undefined && typeof call.body === "object" && call.body !== null
        ? { ...(call.body as Record<string, unknown>) }
        : undefined;
    const put = (key: string, value: unknown) => {
      if (spec.place === "body" && body) body[key] = value;
      else
        query[key] =
          typeof value === "number" || typeof value === "string" ? value : JSON.stringify(value);
    };
    put(spec.sizeParam, size);
    for (const { param } of spec.cursors) {
      if (!isEmpty(cursor[param])) put(param, cursor[param]);
    }
    const page = await callHubspot(access, { ...call, query, body: body ?? call.body }, options);
    const found = readPath(page, spec.itemsKey);
    if (!Array.isArray(found) || found.length === 0) break;
    items.push(...found);
    let more: boolean;
    if (spec.more === "paging") {
      more = !isEmpty(readPath(page, "paging.next.after"));
    } else {
      more = readPath(page, "hasMore") === true || readPath(page, "has-more") === true;
    }
    if (!more) break;
    let moved = false;
    for (const { param, from } of spec.cursors) {
      const next = readPath(page, from);
      if (!isEmpty(next)) moved = true;
      cursor[param] = next;
    }
    // No cursor in the answer means that the loop cannot go on.
    if (!moved) break;
  }
  return items.slice(0, wanted);
}
