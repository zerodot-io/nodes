// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const HOME_ASSISTANT_CREDENTIAL = "home_assistant.api";

export type HomeAssistantAccess = { baseUrl: string; accessToken: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type HomeAssistantRequest = {
  method: "GET" | "POST";
  /** Path after the base URL, for example `/api/states`. */
  path: string;
  body?: Record<string, unknown>;
};

/** The base URL and access token from a credential. */
export function homeAssistantAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): HomeAssistantAccess {
  if (!credential || credential.type !== HOME_ASSISTANT_CREDENTIAL) {
    throw new Error("The node needs a Home Assistant credential");
  }
  const { baseUrl, accessToken } = credential.data;
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
    throw new Error('The credential has no "baseUrl"');
  }
  if (typeof accessToken !== "string" || accessToken.trim() === "") {
    throw new Error('The credential has no "accessToken"');
  }
  return { baseUrl: baseUrl.trim().replace(/\/+$/, ""), accessToken: accessToken.trim() };
}

/** An error from Home Assistant. The message never includes the access token. */
export class HomeAssistantError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "HomeAssistantError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  400: "Home Assistant rejected the request. Check the parameters",
  401: "Home Assistant did not accept the access token. Check the long-lived access token",
  403: "Home Assistant denied this action. The access token may lack permission",
  404: "Home Assistant could not find the requested resource. Check the URL, entity, or service",
  405: "Home Assistant does not allow this method for the requested path",
};

function detailOf(answer: unknown, text: string): string | undefined {
  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    const body = answer as Record<string, unknown>;
    for (const key of ["message", "error"] as const) {
      const value = body[key];
      if (typeof value === "string" && value.trim() !== "") return value.trim();
    }
  }
  const trimmed = text.trim();
  if (trimmed !== "" && trimmed.length < 300) return trimmed;
  return undefined;
}

/** The error for an answer with an error status. */
export function homeAssistantErrorOf(
  label: string,
  status: number,
  answer: unknown,
  text: string,
): HomeAssistantError {
  const parts = [`Home Assistant ${label} failed (${status})`];
  const detail = detailOf(answer, text);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new HomeAssistantError(parts.join(". "), status);
}

/** The full URL for a request path. */
export function buildUrl(baseUrl: string, path: string): string {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const relative = path.startsWith("/") ? path.slice(1) : path;
  return new URL(relative, base).toString();
}

/** One call. Returns the JSON value, or `null` when the answer has no body. */
export async function callHomeAssistant(
  access: HomeAssistantAccess,
  request: HomeAssistantRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access.baseUrl, request.path), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.accessToken}`,
      accept: "application/json, text/plain, */*",
      "user-agent": "zerodot",
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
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
    throw homeAssistantErrorOf(`${request.method} ${request.path}`, response.status, answer, text);
  }

  if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
    return answer as Record<string, unknown>;
  }
  if (Array.isArray(answer)) {
    return { items: answer };
  }
  if (answer === null && text !== "") {
    return { value: text };
  }
  return answer === null ? null : { value: answer };
}
