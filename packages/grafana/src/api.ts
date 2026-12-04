// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const GRAFANA_CREDENTIAL = "grafana.api";

export type GrafanaAccess = { baseUrl: string; apiToken: string; orgId?: string };
export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type GrafanaRequest = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Path after the base URL, for example `/api/dashboards/uid/abc`. */
  path: string;
  query?: Record<string, string | number | boolean | string[] | undefined>;
  body?: Record<string, unknown>;
};

/** The base URL, API token, and optional org ID from a credential. */
export function grafanaAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): GrafanaAccess {
  if (!credential || credential.type !== GRAFANA_CREDENTIAL) {
    throw new Error("The node needs a Grafana credential");
  }
  const { baseUrl, apiToken, orgId } = credential.data;
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
    throw new Error('The credential has no "baseUrl"');
  }
  if (typeof apiToken !== "string" || apiToken.trim() === "") {
    throw new Error('The credential has no "apiToken"');
  }
  const access: GrafanaAccess = {
    baseUrl: baseUrl.trim().replace(/\/+$/, ""),
    apiToken: apiToken.trim(),
  };
  if (typeof orgId === "string" && orgId.trim() !== "") {
    access.orgId = orgId.trim();
  }
  return access;
}

/** An error from Grafana. The message never includes the API token. */
export class GrafanaError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GrafanaError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "Grafana did not accept the API token. Check the service account token in Grafana",
  403: "Grafana denied this action. The service account token may lack access to this resource",
  404: "Grafana could not find the requested resource. Check the UID or ID",
  409: "Grafana rejected the request because of a conflict. Check the resource state",
};

function detailOf(answer: unknown): string | undefined {
  if (typeof answer === "string" && answer.trim() !== "") return answer.trim();
  if (typeof answer !== "object" || answer === null) return undefined;
  const body = answer as Record<string, unknown>;

  for (const key of ["message", "error", "detail", "status"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** The error for an answer with an error status. */
export function grafanaErrorOf(label: string, status: number, answer: unknown): GrafanaError {
  const parts = [`Grafana ${label} failed (${status})`];
  const detail = detailOf(answer);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new GrafanaError(parts.join(". "), status);
}

/** The full URL, with query values. Empty values are left out. */
export function buildUrl(
  access: GrafanaAccess,
  path: string,
  query: GrafanaRequest["query"] = {},
): string {
  const base = access.baseUrl.endsWith("/") ? access.baseUrl : `${access.baseUrl}/`;
  const relative = path.startsWith("/") ? path.slice(1) : path;
  const url = new URL(relative, base);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item === "") continue;
        url.searchParams.append(key, item);
      }
      continue;
    }
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One call. Returns the JSON value, or `null` when the answer has no body. */
export async function callGrafana(
  access: GrafanaAccess,
  request: GrafanaRequest,
  options: CallOptions,
): Promise<unknown> {
  const hasBody = request.body !== undefined;
  const response = await fetch(buildUrl(access, request.path, request.query), {
    method: request.method,
    headers: {
      authorization: `Bearer ${access.apiToken}`,
      accept: "application/json",
      "user-agent": "zerodot",
      ...(access.orgId ? { "x-grafana-org-id": access.orgId } : {}),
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
      answer = text;
    }
  }

  if (!response.ok) {
    throw grafanaErrorOf(`${request.method} ${request.path}`, response.status, answer);
  }

  return answer;
}
