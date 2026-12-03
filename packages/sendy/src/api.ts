// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const SENDY_CREDENTIAL = "sendy.apiKey";

export type SendyAccess = { baseUrl: string; apiKey: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type SendyRequest = {
  /** Path on the Sendy installation, for example `/subscribe`. */
  path: string;
  /** Form fields. The API key is added when `apiKey` is true. */
  body: Record<string, string | number | boolean | undefined>;
  /** Include the credential API key in the form body. */
  apiKey?: boolean;
};

const STATUS_RESULTS = new Set([
  "Subscribed",
  "Unsubscribed",
  "Unconfirmed",
  "Bounced",
  "Soft bounced",
  "Complained",
]);

/** The base URL and API key from a credential. */
export function sendyAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): SendyAccess {
  if (!credential || credential.type !== SENDY_CREDENTIAL) {
    throw new Error("The node needs a Sendy credential");
  }
  const { baseUrl, apiKey } = credential.data;
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
    throw new Error('The credential has no "baseUrl"');
  }
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  return { baseUrl: normalizeBaseUrl(baseUrl), apiKey: apiKey.trim() };
}

/** The base URL with one trailing slash, so paths resolve under it. */
export function normalizeBaseUrl(value: string): string {
  const url = new URL(value.trim());
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error('The credential "baseUrl" must use http or https');
  }
  url.hash = "";
  url.search = "";
  const path = url.pathname.replace(/\/+$/, "");
  url.pathname = `${path}/`;
  return url.toString();
}

/** An error from Sendy. The message never includes the API key. */
export class SendyError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "SendyError";
    this.status = status;
  }
}

function detailOf(answer: unknown, text: string): string | undefined {
  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    const body = answer as Record<string, unknown>;
    for (const key of ["message", "error", "detail"] as const) {
      const value = body[key];
      if (typeof value === "string" && value.trim() !== "") return value.trim();
    }
  }
  const trimmed = text.trim();
  return trimmed === "" ? undefined : trimmed;
}

const HINTS: Array<{ match: (detail: string, status: number) => boolean; hint: string }> = [
  {
    match: (detail, status) => status === 401 || /invalid api key/i.test(detail),
    hint: "Check the API key in your Sendy settings",
  },
  {
    match: (detail) => /invalid list id|list does not exist/i.test(detail),
    hint: "Check the list ID in Sendy",
  },
  {
    match: (detail) => /brand does not exist|invalid brand/i.test(detail),
    hint: "Check the brand ID in Sendy",
  },
  {
    match: (detail) => /email does not exist/i.test(detail),
    hint: "Check the email address and list ID",
  },
];

/** The error for an answer with an error status or an error message. */
export function sendyErrorOf(
  label: string,
  status: number,
  answer: unknown,
  text: string,
): SendyError {
  const detail = detailOf(answer, text);
  const parts = [`Sendy ${label} failed (${status})`];
  if (detail) parts.push(detail);
  const hint = HINTS.find((entry) => entry.match(detail ?? "", status))?.hint;
  if (hint) parts.push(hint);
  return new SendyError(parts.join(". "), status);
}

/** The full URL for a Sendy path. */
export function buildUrl(baseUrl: string, path: string): string {
  const clean = path.replace(/^\/+/, "");
  return new URL(clean, baseUrl).toString();
}

/** True when the plain-text response is a known Sendy error. */
export function isSendyErrorText(text: string): boolean {
  const value = text.trim();
  if (value === "") return true;
  if (value === "true" || value === "1") return false;
  if (STATUS_RESULTS.has(value)) return false;
  if (/^Campaign created/.test(value) || /^Campaign scheduled/.test(value)) return false;
  if (/^\d+$/.test(value)) return false;
  return true;
}

/** The form body, with empty values left out and the API key added when requested. */
export function buildForm(access: SendyAccess, request: SendyRequest): URLSearchParams {
  const form = new URLSearchParams();
  if (request.apiKey) form.set("api_key", access.apiKey);
  for (const [key, value] of Object.entries(request.body)) {
    if (value === undefined || value === "") continue;
    form.set(key, String(value));
  }
  return form;
}

/** One form-encoded POST call. Returns the JSON object or a `{ result }` object for plain text. */
export async function callSendy(
  access: SendyAccess,
  request: SendyRequest,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const response = await fetch(buildUrl(access.baseUrl, request.path), {
    method: "POST",
    headers: {
      accept: "application/json, text/plain, */*",
      "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
      "user-agent": "zerodot",
    },
    body: buildForm(access, request).toString(),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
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

  if (!response.ok) {
    throw sendyErrorOf(request.path, response.status, answer, text);
  }

  if (typeof answer === "object" && answer !== null) {
    return Array.isArray(answer) ? { result: answer } : (answer as Record<string, unknown>);
  }

  const trimmed = text.trim();
  if (isSendyErrorText(trimmed)) {
    throw sendyErrorOf(request.path, 200, answer, text);
  }

  return { result: trimmed };
}
