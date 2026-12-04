// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const CRISP_CREDENTIAL = "crisp.api";
export const CRISP_BASE_URL = "https://api.crisp.chat/v1";

export type CrispTier = "plugin" | "website";

export type CrispAccess = {
  baseUrl: string;
  identifier: string;
  key: string;
  tier: CrispTier;
  websiteId?: string;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type CrispRequest = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Path after the API base, for example `/website/{websiteId}/conversations/1`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The base URL, auth, and tier from a credential. */
export function crispAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): CrispAccess {
  if (!credential || credential.type !== CRISP_CREDENTIAL) {
    throw new Error("The node needs a Crisp credential");
  }
  const identifier = text(credential.data.identifier);
  if (!identifier) {
    throw new Error('The credential has no "identifier"');
  }
  const key =
    typeof credential.data.key === "string" && credential.data.key !== ""
      ? credential.data.key
      : undefined;
  if (!key) {
    throw new Error('The credential has no "key"');
  }
  const tier = credential.data.tier === "website" ? "website" : "plugin";
  const websiteId = text(credential.data.websiteId);
  return { baseUrl: CRISP_BASE_URL, identifier, key, tier, websiteId };
}

/** An error from Crisp. The message never includes the key. */
export class CrispError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "CrispError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Crisp did not accept the credentials. Check the identifier, key, and tier",
  403: "Crisp denied this action. The credentials may lack access to this website",
  404: "Crisp could not find the requested resource. Check the website ID, session ID, or people ID",
  409: "Crisp rejected the request because of a conflict. Check the resource state",
  422: "Crisp rejected the request. Check the provided fields",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;
  for (const key of ["reason", "message", "error"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function crispErrorOf(label: string, status: number, answer: unknown): CrispError {
  const parts = [`Crisp ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new CrispError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  access: CrispAccess,
  path: string,
  query: CrispRequest["query"] = {},
): string {
  const base = access.baseUrl.endsWith("/") ? access.baseUrl : `${access.baseUrl}/`;
  const relative = path.startsWith("/") ? path.slice(1) : path;
  const url = new URL(relative, base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the unwrapped `data`, or `null` when there is no data. */
export async function callCrisp(
  access: CrispAccess,
  request: CrispRequest,
  options: CallOptions,
): Promise<unknown> {
  const hasBody = request.body !== undefined;
  const authorization = `Basic ${Buffer.from(`${access.identifier}:${access.key}`).toString("base64")}`;
  const response = await fetch(buildUrl(access, request.path, request.query), {
    method: request.method,
    headers: {
      authorization,
      accept: "application/json",
      "user-agent": "zerodot",
      "X-Crisp-Tier": access.tier,
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const textBody = await response.text();
  let answer: unknown = null;
  if (textBody !== "") {
    try {
      answer = JSON.parse(textBody);
    } catch {
      answer = null;
    }
  }

  if (!response.ok) {
    throw crispErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  if (typeof answer === "object" && answer !== null) {
    const body = answer as Record<string, unknown>;
    if (body.error === true) {
      throw crispErrorOf(`${request.method} ${request.path}`, response.status, answer);
    }
    if ("data" in body) return body.data;
  }

  return answer;
}
