// SPDX-License-Identifier: AGPL-3.0-only
import { isRecord, type ResolvedCredential } from "@zerodot/node-sdk";

export const CONVEX_CREDENTIAL = "convex.connection";

export type ConvexAuthType = "none" | "bearer";

export type ConvexAccess = {
  deploymentUrl: string;
  authType: ConvexAuthType;
  token?: string;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type ConvexFunctionKind = "query" | "mutation" | "action";

/** An error from Convex. The message never includes the token. */
export class ConvexError extends Error {
  readonly status: number;
  readonly errorData?: unknown;

  constructor(message: string, status: number, errorData?: unknown) {
    super(message);
    this.name = "ConvexError";
    this.status = status;
    this.errorData = errorData;
  }
}

const HINTS: Record<number, string> = {
  400: "Convex rejected the request. Check the function path and args",
  401: "Convex did not accept the token. Check the bearer token",
  403: "Convex denied this action. Check the bearer token and function access",
  404: "Convex did not find the endpoint. Check the deployment URL",
  429: "Convex rate limit reached. Try again later",
  500: "Convex returned a server error. Try again later",
};

const optionalText = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
};

/** Normalize and validate the Convex deployment URL. */
export function normalizeDeploymentUrl(raw: unknown): string {
  const text = optionalText(raw);
  if (!text) {
    throw new Error('The credential has no "deploymentUrl"');
  }
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    throw new Error('The Convex credential "deploymentUrl" is not a valid URL');
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error('The Convex credential "deploymentUrl" must use http or https');
  }
  // A query or hash is dropped. A pasted trailing `/api` is dropped too: the node adds it.
  const path = parsed.pathname.replace(/\/+$/, "").replace(/\/api$/, "");
  return `${parsed.origin}${path}`;
}

/** The deployment URL and auth settings from a credential. */
export function convexAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): ConvexAccess {
  if (!credential || credential.type !== CONVEX_CREDENTIAL) {
    throw new Error("The node needs a Convex connection credential");
  }
  const deploymentUrl = normalizeDeploymentUrl(credential.data.deploymentUrl);
  const authType: ConvexAuthType = credential.data.authType === "bearer" ? "bearer" : "none";
  const token = optionalText(credential.data.token);
  if (authType === "bearer" && !token) {
    throw new Error('The credential uses bearer auth but has no "token"');
  }
  return {
    deploymentUrl,
    authType,
    ...(token ? { token } : {}),
  };
}

/** Parse function args from config. Accepts an object or a JSON string. */
export function parseArgs(raw: unknown): Record<string, unknown> {
  if (raw === undefined || raw === null || raw === "") return {};
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed === "") return {};
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error("Convex args must be valid JSON");
    }
    if (!isRecord(parsed)) {
      throw new Error("Convex args must be a JSON object");
    }
    return parsed;
  }
  if (isRecord(raw)) return raw;
  throw new Error("Convex args must be a JSON object");
}

function detailOf(answer: unknown): string | undefined {
  if (!isRecord(answer)) return undefined;
  for (const key of ["errorMessage", "message", "error", "detail"] as const) {
    const value = answer[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function convexErrorOf(
  label: string,
  status: number,
  answer: unknown,
  errorData?: unknown,
): ConvexError {
  const parts = [`Convex ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new ConvexError(parts.join(". "), status, errorData);
}

/** Call a Convex query, mutation, or action endpoint. */
export async function callConvex(
  access: ConvexAccess,
  kind: ConvexFunctionKind,
  path: string,
  args: Record<string, unknown>,
  options: CallOptions,
): Promise<unknown> {
  const fnPath = path.trim();
  if (!fnPath) {
    throw new Error("Convex function path is required");
  }

  const url = `${access.deploymentUrl}/api/${kind}`;
  const headers: Record<string, string> = {
    accept: "application/json",
    "content-type": "application/json",
    "user-agent": "zerodot",
  };
  if (access.authType === "bearer" && access.token) {
    headers.authorization = `Bearer ${access.token}`;
  }

  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({ path: fnPath, args, format: "json" }),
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
    throw convexErrorOf(`${kind} ${fnPath}`, response.status, answer);
  }

  if (!isRecord(answer)) {
    throw new ConvexError(
      `Convex ${kind} ${fnPath} returned an unexpected response`,
      response.status,
    );
  }

  if (answer.status === "success") {
    return answer.value;
  }

  if (answer.status === "error") {
    throw convexErrorOf(
      `${kind} ${fnPath}`,
      response.status,
      answer,
      "errorData" in answer ? answer.errorData : undefined,
    );
  }

  throw new ConvexError(`Convex ${kind} ${fnPath} returned an unknown status`, response.status);
}
