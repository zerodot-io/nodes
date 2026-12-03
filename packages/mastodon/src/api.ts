// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const MASTODON_CREDENTIAL = "mastodon.accessToken";

export type MastodonAccess = { instanceUrl: string; accessToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

/** The instance address and access token of a credential. */
export function mastodonAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): MastodonAccess {
  if (!credential || credential.type !== MASTODON_CREDENTIAL) {
    throw new Error("The node needs a Mastodon credential");
  }
  const { instanceUrl, accessToken } = credential.data;
  if (typeof accessToken !== "string" || accessToken.trim() === "") {
    throw new Error('The credential has no "accessToken"');
  }
  const raw = typeof instanceUrl === "string" ? instanceUrl.trim() : "";
  const base = raw.replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) {
    throw new Error('The "instanceUrl" must start with http:// or https://');
  }
  return { instanceUrl: base, accessToken: accessToken.trim() };
}

/** An error that Mastodon gave. */
export class MastodonError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "MastodonError";
    this.status = status;
  }
}

/** Short help for the errors that people see most. */
const HINTS: Record<number, string> = {
  401: "Check the access token",
  403: "The access token cannot do this action. Check the app permissions",
  404: "Mastodon did not find the resource. Check the ID or the instance URL",
  422: "Mastodon could not process the request. Check the fields",
  429: "Mastodon limits the requests. Try again later",
};

type MastodonAnswer = { error?: unknown; error_description?: unknown; message?: unknown };

/** The error for an answer with an error status. The text never has the token. */
export function mastodonErrorOf(label: string, status: number, answer: unknown) {
  const body = typeof answer === "object" && answer !== null ? (answer as MastodonAnswer) : null;
  const detail = body?.error_description ?? body?.error ?? body?.message;
  const parts = [`Mastodon ${label} failed (${status})`];
  if (typeof detail === "string" && detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new MastodonError(parts.join(". "), status);
}

export type Call = {
  method: "GET" | "POST" | "DELETE";
  /** The path after the instance address, such as `/api/v1/statuses`. */
  path: string;
  /** The query of the address. Empty values are left out. */
  query?: Record<string, unknown>;
  /** A JSON body. */
  body?: Record<string, unknown>;
};

/** The query text. Empty values are left out. */
export function searchOf(query: Record<string, unknown> | undefined): URLSearchParams {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  return search;
}

/** One call. Objects are returned as-is. Arrays and other JSON go in `value`. */
export async function callMastodon(
  access: MastodonAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const url = new URL(`${access.instanceUrl}${call.path}`);
  for (const [key, value] of searchOf(call.query)) url.searchParams.append(key, value);
  const label = `${call.method} ${call.path}`;
  const hasBody = call.body !== undefined && call.method !== "GET";
  const response = await fetch(url, {
    method: call.method,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${access.accessToken}`,
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    body: hasBody ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  const answer: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw mastodonErrorOf(label, response.status, answer);
  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null || answer === undefined ? {} : { value: answer };
}
