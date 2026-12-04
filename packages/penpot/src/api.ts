// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const PENPOT_CREDENTIAL = "penpot.api";

export type PenpotAccess = { baseUrl: string; accessToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** Normalizes and validates a Penpot server URL. */
export function parseBaseUrl(raw: unknown): string {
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
  return value.replace(/\/+$/, "");
}

/** The base URL and access token from a Penpot credential. */
export function penpotAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): PenpotAccess {
  if (!credential || credential.type !== PENPOT_CREDENTIAL) {
    throw new Error("The node needs a Penpot credential");
  }
  const baseUrl = parseBaseUrl(credential.data.baseUrl);
  const accessToken = text(credential.data.accessToken);
  if (!accessToken) throw new Error('The credential has no "accessToken"');
  return { baseUrl, accessToken };
}

/** An error from Penpot. The message never includes the access token. */
export class PenpotError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "PenpotError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  400: "Penpot rejected the request. Check the provided fields",
  401: "Penpot did not accept the access token. Check the token in Penpot",
  403: "Penpot denied this action. The access token may lack access to this resource",
  404: "Penpot could not find the requested resource. Check the IDs and names",
  409: "Penpot rejected the request because of a conflict. Check the resource state",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  for (const key of ["message", "hint", "error", "code", "explain"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function penpotErrorOf(label: string, status: number, answer: unknown): PenpotError {
  const parts = [`Penpot ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new PenpotError(parts.join(". "), status);
}

function requestSignal(options: CallOptions): AbortSignal {
  return AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
}

/** The full URL for a Penpot RPC command. */
export function commandUrl(baseUrl: string, command: string): string {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return new URL(`api/rpc/command/${command}`, base).toString();
}

async function readBody(response: Response): Promise<unknown> {
  const body = await response.text();
  if (body === "") return null;
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

/** One Penpot RPC command call. Returns the JSON value, or `null` when the answer has no body. */
export async function callPenpot(
  access: PenpotAccess,
  command: string,
  body: Record<string, unknown>,
  options: CallOptions,
): Promise<unknown> {
  const response = await fetch(commandUrl(access.baseUrl, command), {
    method: "POST",
    headers: {
      authorization: `Token ${access.accessToken}`,
      accept: "application/json",
      "content-type": "application/json",
      "user-agent": "zerodot",
    },
    body: JSON.stringify(body),
    redirect: "error",
    signal: requestSignal(options),
  });

  const answer = await readBody(response);
  if (!response.ok) {
    throw penpotErrorOf(`POST /api/rpc/command/${command}`, response.status, answer);
  }

  return answer;
}
