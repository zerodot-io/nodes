// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const ELEVENLABS_CREDENTIAL = "elevenlabs.api";
export const ELEVENLABS_BASE = "https://api.elevenlabs.io";

export type ElevenLabsAccess = { apiKey: string; baseUrl: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type ElevenLabsRequest = {
  method: "GET" | "POST" | "DELETE";
  /** Path after the host, for example `/v1/models`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

/** The access from a credential. */
export function elevenLabsAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): ElevenLabsAccess {
  if (!credential || credential.type !== ELEVENLABS_CREDENTIAL) {
    throw new Error("The node needs an ElevenLabs API credential");
  }
  const { apiKey, baseUrl } = credential.data;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  const rawBase =
    typeof baseUrl === "string" && baseUrl.trim() !== "" ? baseUrl.trim() : ELEVENLABS_BASE;
  let normalized: string;
  try {
    const url = new URL(rawBase);
    normalized = url.toString().replace(/\/+$/, "");
  } catch {
    throw new Error('The credential has an invalid "baseUrl"');
  }
  return { apiKey: apiKey.trim(), baseUrl: normalized };
}

/** An error from ElevenLabs. The message never includes the API key. */
export class ElevenLabsError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ElevenLabsError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "ElevenLabs did not accept the API key. Check the key in ElevenLabs",
  403: "ElevenLabs denied this action. The API key may lack access",
  404: "ElevenLabs could not find the requested resource. Check the IDs",
  429: "ElevenLabs rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer === "string" && answer.trim() !== "") return answer.trim();
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["message", "error"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }

  const { detail } = body;
  if (typeof detail === "string" && detail.trim() !== "") return detail.trim();
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (typeof item === "object" && item !== null) {
          const msg = (item as Record<string, unknown>).msg;
          if (typeof msg === "string" && msg.trim() !== "") return msg.trim();
        }
        return undefined;
      })
      .filter((item): item is string => Boolean(item));
    if (parts.length > 0) return parts.join("; ");
  }
  if (typeof detail === "object" && detail !== null) {
    const msg = (detail as Record<string, unknown>).message;
    if (typeof msg === "string" && msg.trim() !== "") return msg.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function elevenLabsErrorOf(label: string, status: number, answer: unknown): ElevenLabsError {
  const parts = [`ElevenLabs ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new ElevenLabsError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  baseUrl: string,
  path: string,
  query: ElevenLabsRequest["query"] = {},
): string {
  const base = new URL(baseUrl);
  const basePath = base.pathname.replace(/\/+$/, "");
  const suffix = path.startsWith("/") ? path : `/${path}`;
  base.pathname = `${basePath}${suffix}` || "/";
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    base.searchParams.set(key, String(value));
  }
  return base.toString();
}

async function parseAnswer(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === "") return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** One JSON call. Returns the JSON object, or `null` when the answer has no body. */
export async function callElevenLabs(
  access: ElevenLabsAccess,
  request: ElevenLabsRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
    method: request.method,
    headers: {
      "xi-api-key": access.apiKey,
      accept: "application/json",
      "user-agent": "zerodot",
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const answer = await parseAnswer(response);
  if (!response.ok) {
    throw elevenLabsErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  return answer === null ? null : { value: answer };
}

export type ElevenLabsAudio = {
  bytes: Uint8Array;
  contentType: string;
  headers: Headers;
};

/** One audio call. Returns bytes and response headers on success. */
export async function callElevenLabsAudio(
  access: ElevenLabsAccess,
  request: ElevenLabsRequest,
  options: CallOptions,
): Promise<ElevenLabsAudio> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
    method: request.method,
    headers: {
      "xi-api-key": access.apiKey,
      accept: "*/*",
      "user-agent": "zerodot",
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  if (!response.ok) {
    const answer = await parseAnswer(response);
    throw elevenLabsErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  const contentType = response.headers.get("content-type")?.split(";")[0]?.trim() || "audio/mpeg";
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType,
    headers: response.headers,
  };
}
