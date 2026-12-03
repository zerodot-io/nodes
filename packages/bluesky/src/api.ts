// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const BLUESKY_CREDENTIAL = "bluesky.appPassword";
export const BLUESKY_SERVICE = "https://bsky.social";
export const POST_COLLECTION = "app.bsky.feed.post";

export type BlueskyCredentialData = {
  service: string;
  identifier: string;
  appPassword: string;
};

export type BlueskySession = {
  accessJwt: string;
  did: string;
  handle: string;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The normalized service URL from credential data or a raw string. */
export function blueskyService(data: Record<string, unknown> | string | undefined): string {
  const raw = typeof data === "string" ? data : text(data?.service);
  const base = raw || BLUESKY_SERVICE;
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw new Error("The service URL is not valid");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("The service URL must start with http:// or https://");
  }
  return url.toString().replace(/\/+$/, "");
}

/** The credential data needed to create a session. */
export function blueskyCredentialData(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): BlueskyCredentialData {
  if (!credential || credential.type !== BLUESKY_CREDENTIAL) {
    throw new Error("The node needs a Bluesky credential");
  }
  const identifier = text(credential.data.identifier);
  if (!identifier) throw new Error('The credential has no "identifier"');
  const appPassword =
    typeof credential.data.appPassword === "string" ? credential.data.appPassword : "";
  if (!appPassword.trim()) throw new Error('The credential has no "appPassword"');
  return {
    service: blueskyService(credential.data),
    identifier,
    appPassword,
  };
}

type ErrorBody = {
  error?: unknown;
  message?: unknown;
};

/** A safe error message from a Bluesky/XRPC response. Never includes secrets. */
export function blueskyErrorMessage(status: number, body: unknown): string {
  const record = typeof body === "object" && body !== null ? (body as ErrorBody) : null;
  const detail =
    typeof record?.message === "string" && record.message.trim()
      ? record.message.trim()
      : typeof record?.error === "string" && record.error.trim()
        ? record.error.trim()
        : "no message";
  const hint =
    status === 401
      ? " Check the identifier and app password."
      : status === 403
        ? " Check that the credential has access to this action."
        : status === 429
          ? " The rate limit is reached. Try again later."
          : "";
  return `Bluesky request failed (${status}): ${detail}.${hint}`;
}

/** Creates a session with an app password. */
export async function createSession(
  data: BlueskyCredentialData,
  options: CallOptions,
): Promise<BlueskySession> {
  const response = await fetch(`${data.service}/xrpc/com.atproto.server.createSession`, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "user-agent": "zerodot",
    },
    body: JSON.stringify({ identifier: data.identifier, password: data.appPassword }),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) throw new Error(blueskyErrorMessage(response.status, body));
  const accessJwt = text(body?.accessJwt);
  const did = text(body?.did);
  const handle = text(body?.handle);
  if (!accessJwt || !did) {
    throw new Error("Bluesky did not return a valid session");
  }
  return { accessJwt, did, handle: handle ?? data.identifier };
}

export type BlueskyCall = {
  method: "GET" | "POST";
  path: string;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
  /** If false, do not send the Authorization header. Default true. */
  auth?: boolean;
};

function buildUrl(service: string, path: string, query?: BlueskyCall["query"]): string {
  const url = new URL(path, service);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) url.searchParams.append(key, item);
    } else {
      url.searchParams.set(key, value);
    }
  }
  return url.toString();
}

/** One XRPC call. Returns parsed JSON, or null for empty responses. */
export async function callBluesky(
  service: string,
  session: BlueskySession | null,
  call: BlueskyCall,
  options: CallOptions,
): Promise<unknown> {
  const headers: Record<string, string> = {
    accept: "application/json",
    "user-agent": "zerodot",
  };
  if (call.auth !== false) {
    if (!session?.accessJwt) throw new Error("The node needs a Bluesky session");
    headers.authorization = `Bearer ${session.accessJwt}`;
  }
  let body: string | undefined;
  if (call.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(call.body);
  }
  const response = await fetch(buildUrl(service, call.path, call.query), {
    method: call.method,
    headers,
    body,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (response.status === 204) return null;
  const raw = await response.text();
  const parsed = raw.trim() ? safeJson(raw) : null;
  if (!response.ok) throw new Error(blueskyErrorMessage(response.status, parsed));
  return parsed;
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** Parses an AT URI: at://repo/collection/rkey */
export function parseAtUri(uri: string): { repo: string; collection: string; rkey: string } {
  const value = uri.trim();
  const match = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(value);
  const repo = match?.[1];
  const collection = match?.[2];
  const rkey = match?.[3];
  if (!repo || !collection || !rkey) {
    throw new Error('The post URI must be in the form "at://did/collection/rkey"');
  }
  return { repo, collection, rkey };
}
