// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const OPENWEATHER_CREDENTIAL = "openweather.apiKey";
export const DEFAULT_BASE_URL = "https://api.openweathermap.org";

export type OpenWeatherAccess = { apiKey: string; baseUrl: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

/** The API key and base address of a credential. */
export function openWeatherAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): OpenWeatherAccess {
  if (!credential || credential.type !== OPENWEATHER_CREDENTIAL) {
    throw new Error("The node needs an OpenWeather credential");
  }
  const { apiKey, baseUrl } = credential.data;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error('The credential has no "apiKey"');
  }
  const raw = typeof baseUrl === "string" && baseUrl.trim() !== "" ? baseUrl.trim() : null;
  const base = (raw ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) {
    throw new Error('The "baseUrl" must start with http:// or https://');
  }
  return { apiKey: apiKey.trim(), baseUrl: base };
}

/** An error that OpenWeather gave. */
export class OpenWeatherError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "OpenWeatherError";
    this.status = status;
  }
}

/** Short help for the errors that people see most. */
const HINTS: Record<number, string> = {
  401: "OpenWeather did not accept the API key. Check the key, or make a new one",
  404: "OpenWeather did not find the resource. Check the location or coordinates",
  429: "OpenWeather limits the requests. Try again later",
};

type OpenWeatherAnswer = { message?: unknown; cod?: unknown };

function redact(text: string, apiKey: string): string {
  if (!apiKey) return text;
  return text.split(apiKey).join("[redacted]");
}

/** The error for an answer with an error status. The text never has the key. */
export function openWeatherErrorOf(
  label: string,
  status: number,
  answer: unknown,
  apiKey: string,
): OpenWeatherError {
  const body = typeof answer === "object" && answer !== null ? (answer as OpenWeatherAnswer) : null;
  const detail = body?.message;
  const parts = [`OpenWeather ${label} failed (${status})`];
  if (typeof detail === "string" && detail) parts.push(redact(detail, apiKey));
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new OpenWeatherError(parts.join(". "), status);
}

export type Call = {
  method: "GET";
  /** The path after the base address, such as `/data/2.5/weather`. */
  path: string;
  /** The query of the address. Empty values are left out. `appid` is added by the call. */
  query?: Record<string, unknown>;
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

/** One call. The answer is JSON. */
export async function callOpenWeather(
  access: OpenWeatherAccess,
  call: Call,
  options: CallOptions,
): Promise<unknown> {
  const url = new URL(`${access.baseUrl}${call.path}`);
  for (const [key, value] of searchOf(call.query)) url.searchParams.append(key, value);
  url.searchParams.set("appid", access.apiKey);
  const label = `${call.method} ${call.path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: call.method,
      headers: { accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "request failed";
    throw new OpenWeatherError(`OpenWeather ${label} failed. ${redact(detail, access.apiKey)}`, 0);
  }

  const text = await response.text().catch(() => "");
  let answer: unknown = null;
  if (text) {
    try {
      answer = JSON.parse(text);
    } catch {
      answer = text;
    }
  }
  if (!response.ok) throw openWeatherErrorOf(label, response.status, answer, access.apiKey);
  return answer;
}
