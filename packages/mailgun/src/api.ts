// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const MAILGUN_CREDENTIAL = "mailgun.apiKey";

export const API_DOMAINS = ["api.mailgun.net", "api.eu.mailgun.net"] as const;
export type ApiDomain = (typeof API_DOMAINS)[number];

export type MailgunAccess = {
  apiDomain: ApiDomain;
  emailDomain: string;
  apiKey: string;
  webhookSigningKey?: string;
};
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const isApiDomain = (value: unknown): value is ApiDomain =>
  API_DOMAINS.some((domain) => domain === value);

/** The settings of a credential. The API Domain is the US region when it is empty. */
export function mailgunAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): MailgunAccess {
  if (!credential || credential.type !== MAILGUN_CREDENTIAL) {
    throw new Error("The node needs a Mailgun credential");
  }
  const { apiDomain, emailDomain, apiKey, webhookSigningKey } = credential.data;
  if (typeof emailDomain !== "string" || emailDomain.trim() === "") {
    throw new Error('The credential has no "emailDomain"');
  }
  if (typeof apiKey !== "string" || apiKey === "") {
    throw new Error('The credential has no "apiKey"');
  }
  if (apiDomain !== undefined && apiDomain !== "" && !isApiDomain(apiDomain)) {
    throw new Error(`The "apiDomain" must be ${API_DOMAINS.join(" or ")}`);
  }
  return {
    apiDomain: isApiDomain(apiDomain) ? apiDomain : "api.mailgun.net",
    emailDomain: emailDomain.trim(),
    apiKey,
    webhookSigningKey:
      typeof webhookSigningKey === "string" && webhookSigningKey !== ""
        ? webhookSigningKey
        : undefined,
  };
}

/** An error that Mailgun gave. */
export class MailgunError extends Error {
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "MailgunError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/** Short help for the statuses that people see most. */
const HINTS: Record<number, string> = {
  401: "Mailgun did not accept the API key. Check the key and the API Domain (US or EU)",
  402: "Mailgun asks for payment for this account",
  403: "The API key cannot do this. Use a key with more rights",
  404: "Mailgun did not find the resource. Check the Email Domain and the API Domain (US or EU)",
  413: "The message is too large. The limit is 25 MB",
  429: "Mailgun limits the requests. Try again later",
};

export const basicAuth = (apiKey: string): string =>
  `Basic ${Buffer.from(`api:${apiKey}`).toString("base64")}`;

export const baseUrl = (access: MailgunAccess): string => `https://${access.apiDomain}`;

const retryAfterOf = (header: string | null): number | undefined => {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

export type Call = {
  method: "GET" | "POST";
  /** A path that starts with `/v3` or `/v4`. */
  path: string;
  /** The form of a POST, as multipart/form-data. */
  form?: FormData;
};

/** One call. The key is sent as Basic auth with the user `api`. HTTP 429 means a rate limit. */
export async function callMailgun(
  access: MailgunAccess,
  call: Call,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const label = `${call.method} ${call.path.split("/").slice(-1)[0]}`;
  const response = await fetch(`${baseUrl(access)}${call.path}`, {
    method: call.method,
    // fetch sets the content type with the boundary for a FormData body.
    headers: { authorization: basicAuth(access.apiKey), accept: "application/json" },
    body: call.method === "POST" ? call.form : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  const answer = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (response.status === 429) {
    const retryAfter = retryAfterOf(response.headers.get("retry-after"));
    const wait = retryAfter === undefined ? "" : ` Try again in ${retryAfter} seconds`;
    throw new MailgunError(`Mailgun ${label} failed (429). ${HINTS[429]}.${wait}`, 429, retryAfter);
  }
  if (!response.ok) {
    const parts = [`Mailgun ${label} failed (${response.status})`];
    if (typeof answer?.message === "string" && answer.message) parts.push(answer.message);
    const hint = HINTS[response.status];
    if (hint) parts.push(hint);
    throw new MailgunError(parts.join(". "), response.status);
  }
  return answer ?? {};
}
