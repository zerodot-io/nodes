// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const PIHOLE_CREDENTIAL = "pihole.api";

export type PiholeAccess = { baseUrl: string; password: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type PiholeRequest = {
  method: "GET" | "POST";
  /** Path after the host, for example `/api/stats/summary`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

export type PiholeSession = { sid: string; csrf: string | null };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** Normalizes and validates a Pi-hole server URL. */
export function parseServerUrl(raw: unknown): string {
  const value = text(raw);
  if (!value) throw new Error('The credential has no "baseUrl"');
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('"baseUrl" is not a valid address');
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error('"baseUrl" must start with http:// or https://');
  }
  // People paste the address of the web interface (/admin) or of the API (/api). Neither is a
  // part of the base address. Any other path is a sub-path of a proxy, and is kept.
  return value
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .replace(/\/(?:admin(?:\/.*)?|api)$/i, "");
}

/** The connection settings from a Pi-hole credential. */
export function piholeAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): PiholeAccess {
  if (!credential || credential.type !== PIHOLE_CREDENTIAL) {
    throw new Error("The node needs a Pi-hole credential");
  }
  const baseUrl = parseServerUrl(credential.data.baseUrl);
  const password =
    typeof credential.data.password === "string" && credential.data.password !== ""
      ? credential.data.password
      : undefined;
  if (!password) throw new Error('The credential has no "password"');
  return { baseUrl, password };
}

/** An error from Pi-hole. The message never includes the password or session ID. */
export class PiholeError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "PiholeError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  400: "Pi-hole rejected the request. Check the parameters",
  401: "Pi-hole did not accept the password or session. Check the password or app password",
  403: "Pi-hole denied this action. Check the password or app password",
  404: "Pi-hole could not find the requested resource. Check the URL and endpoint",
  429: "Pi-hole rate limit reached. Try again later",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  const error = body.error;
  if (typeof error === "object" && error !== null) {
    const err = error as Record<string, unknown>;
    for (const key of ["message", "hint", "key"] as const) {
      const value = err[key];
      if (typeof value === "string" && value.trim() !== "") return value.trim();
    }
  }
  for (const key of ["message", "error"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function piholeErrorOf(label: string, status: number, answer: unknown): PiholeError {
  const parts = [`Pi-hole ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new PiholeError(parts.join(". "), status);
}

function requestSignal(options: CallOptions): AbortSignal {
  return AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  baseUrl: string,
  path: string,
  query: PiholeRequest["query"] = {},
): string {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const relative = path.startsWith("/") ? path.slice(1) : path;
  const url = new URL(relative, base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function readBody(response: Response): Promise<unknown> {
  const textBody = await response.text();
  if (textBody === "") return null;
  try {
    return JSON.parse(textBody);
  } catch {
    return null;
  }
}

/** Authenticates with the Pi-hole v6 API and returns a session ID. */
export async function login(access: PiholeAccess, options: CallOptions): Promise<PiholeSession> {
  const response = await fetch(buildUrl(access.baseUrl, "/api/auth"), {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "user-agent": "zerodot",
    },
    body: JSON.stringify({ password: access.password }),
    redirect: "error",
    signal: requestSignal(options),
  });

  const answer = await readBody(response);
  if (!response.ok) {
    throw piholeErrorOf("POST /api/auth", response.status, answer);
  }

  if (typeof answer !== "object" || answer === null) {
    throw new PiholeError("Pi-hole POST /api/auth failed (200). Unexpected response", 200);
  }
  const session = (answer as Record<string, unknown>).session;
  if (typeof session !== "object" || session === null) {
    throw new PiholeError("Pi-hole POST /api/auth failed (200). Missing session", 200);
  }
  const { sid, csrf, valid } = session as Record<string, unknown>;
  if (valid !== true || typeof sid !== "string" || sid.trim() === "") {
    throw new PiholeError(
      "Pi-hole POST /api/auth failed (200). Session is not valid. Check the password or app password",
      200,
    );
  }
  return { sid: sid.trim(), csrf: typeof csrf === "string" ? csrf : null };
}

const LOGOUT_TIMEOUT_MS = 5000;

/** Ends a session with DELETE /api/auth. Errors are ignored, because the session expires on its own. */
export async function logout(
  access: PiholeAccess,
  session: PiholeSession,
  options: CallOptions,
): Promise<void> {
  try {
    const response = await fetch(buildUrl(access.baseUrl, "/api/auth"), {
      method: "DELETE",
      headers: {
        accept: "application/json",
        "user-agent": "zerodot",
        "X-FTL-SID": session.sid,
      },
      redirect: "error",
      // Not the signal of the run: the session must end also after a timeout or an abort.
      signal: AbortSignal.timeout(Math.min(options.timeoutMs, LOGOUT_TIMEOUT_MS)),
    });
    await response.text();
  } catch {
    // Ignored on purpose: the call result is already known.
  }
}

/** One authenticated call. Returns the JSON object, or `null` when the answer has no body. */
export async function callPiHole(
  access: PiholeAccess,
  request: PiholeRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const session = await login(access, options);
  try {
    const hasBody = request.body !== undefined;
    const response = await fetch(buildUrl(access.baseUrl, request.path, request.query), {
      method: request.method,
      headers: {
        accept: "application/json",
        "user-agent": "zerodot",
        "X-FTL-SID": session.sid,
        ...(hasBody ? { "content-type": "application/json" } : {}),
      },
      ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
      redirect: "error",
      signal: requestSignal(options),
    });

    const answer = await readBody(response);
    if (!response.ok) {
      throw piholeErrorOf(`${request.method} ${request.path}`, response.status, answer);
    }

    if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
      return answer as Record<string, unknown>;
    }
    return answer === null ? null : { value: answer };
  } finally {
    await logout(access, session, options);
  }
}
