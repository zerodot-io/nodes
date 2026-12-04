// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const GUPSHUP_CREDENTIAL = "gupshup.api";
export const GUPSHUP_API = "https://api.gupshup.io";

export type GupshupAccess = {
  apiKey: string;
  appName?: string;
  sourcePhone?: string;
  appId?: string;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type GupshupRequest = {
  method: "GET" | "POST";
  /** Full URL. */
  url: string;
  /** Form fields for a POST, or query values for a GET. */
  args?: Record<string, unknown>;
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The connection settings from a Gupshup credential. */
export function gupshupAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): GupshupAccess {
  if (!credential || credential.type !== GUPSHUP_CREDENTIAL) {
    throw new Error("The node needs a Gupshup credential");
  }
  const apiKey = text(credential.data.apiKey);
  if (!apiKey) throw new Error('The credential has no "apiKey"');
  return {
    apiKey,
    appName: text(credential.data.appName),
    sourcePhone: text(credential.data.sourcePhone),
    appId: text(credential.data.appId),
  };
}

/** An error from Gupshup. The message never includes the API key. */
export class GupshupError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GupshupError";
    this.status = status;
  }
}

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  for (const key of ["message", "error", "details"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function gupshupErrorOf(label: string, status: number, answer: unknown): GupshupError {
  const parts = [`Gupshup ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  return new GupshupError(parts.join(". "), status);
}

/** Form fields for a call. Empty values are left out. */
export function formBody(args: Record<string, unknown> = {}): URLSearchParams {
  const form = new URLSearchParams();
  for (const [key, value] of Object.entries(args)) {
    if (value === undefined || value === null || value === "") continue;
    form.set(key, String(value));
  }
  return form;
}

function requestSignal(options: CallOptions): AbortSignal {
  return AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
}

async function readBody(response: Response): Promise<unknown> {
  const body = await response.text();
  if (body === "") return null;
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

/**
 * One call. A POST has a form body. GET args become query params.
 * The API key is sent as the `apikey` header and never appears in errors.
 */
export async function callGupshup(
  access: GupshupAccess,
  request: GupshupRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | unknown[]> {
  const form = formBody(request.args);
  const url = new URL(request.url);
  if (request.method === "GET") {
    for (const [key, value] of form) url.searchParams.append(key, value);
  }

  const label = `${request.method} ${url.pathname}`;
  const response = await fetch(url, {
    method: request.method,
    headers: {
      apikey: access.apiKey,
      accept: "application/json",
      ...(request.method === "POST"
        ? { "content-type": "application/x-www-form-urlencoded; charset=utf-8" }
        : {}),
    },
    body: request.method === "POST" ? form : undefined,
    redirect: "error",
    signal: requestSignal(options),
  });

  const answer = await readBody(response);
  if (!response.ok) throw gupshupErrorOf(label, response.status, answer);

  if (Array.isArray(answer)) return answer;
  if (typeof answer === "object" && answer !== null) {
    const body = answer as Record<string, unknown>;
    if (typeof body.status === "string" && body.status.toLowerCase() === "error") {
      throw gupshupErrorOf(label, response.status, body);
    }
    return body;
  }
  return answer === null ? {} : { value: answer };
}
