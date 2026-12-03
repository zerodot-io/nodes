// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const CLICKHOUSE_CREDENTIAL = "clickhouse.http";
export const DEFAULT_BASE_URL = "http://localhost:8123";

export type ClickHouseAccess = {
  baseUrl: string;
  username: string;
  password: string;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type ClickHouseRequest = {
  /** SQL query to execute. */
  query: string;
  /** Optional database to run the query in. */
  database?: string;
  /** Additional ClickHouse HTTP query parameters. */
  params?: Record<string, string | number | boolean | undefined>;
};

/** The HTTP access from a credential. */
export function clickhouseAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): ClickHouseAccess {
  if (!credential || credential.type !== CLICKHOUSE_CREDENTIAL) {
    throw new Error("The node needs a ClickHouse HTTP credential");
  }
  const { baseUrl, username, password } = credential.data;
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
    throw new Error('The credential has no "baseUrl"');
  }
  if (typeof username !== "string" || username.trim() === "") {
    throw new Error('The credential has no "username"');
  }
  if (typeof password !== "string") {
    throw new Error('The credential has no "password"');
  }

  const normalized = baseUrl.trim().replace(/\/+$/, "");
  return {
    baseUrl: normalized,
    username: username.trim(),
    password,
  };
}

/** An error from ClickHouse. The message never includes the password. */
export class ClickHouseError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ClickHouseError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "ClickHouse did not accept the credentials. Check the username and password",
  403: "ClickHouse denied this action. The user may lack access to this database or query",
  404: "ClickHouse could not find the requested endpoint. Check the base URL",
};

function detailOf(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  // ClickHouse errors are usually plain text; keep the first useful line.
  const line = trimmed.split("\n").find((value) => value.trim() !== "");
  return line?.trim();
}

/** The error for an answer with an error status. */
export function clickhouseErrorOf(label: string, status: number, text: string): ClickHouseError {
  const parts = [`ClickHouse ${label} failed (${status})`];
  const detail = detailOf(text);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new ClickHouseError(parts.join(". "), status);
}

/** The full URL for the ClickHouse HTTP interface. */
export function buildUrl(
  access: ClickHouseAccess,
  params: ClickHouseRequest["params"] = {},
): string {
  const url = new URL(`${access.baseUrl}/`);
  url.searchParams.set("default_format", "JSON");
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** One query. Returns the parsed JSON object, or `null` when the answer has no body. */
export async function callClickHouse(
  access: ClickHouseAccess,
  request: ClickHouseRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const params: Record<string, string | number | boolean | undefined> = { ...request.params };
  if (request.database?.trim()) params.database = request.database.trim();

  const response = await fetch(buildUrl(access, params), {
    method: "POST",
    headers: {
      "x-clickhouse-user": access.username,
      "x-clickhouse-key": access.password,
      accept: "application/json",
      "content-type": "text/plain; charset=utf-8",
      "user-agent": "zerodot",
    },
    body: request.query,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const text = await response.text();
  if (!response.ok) {
    throw clickhouseErrorOf("query", response.status, text);
  }

  if (text.trim() === "") return null;

  try {
    const answer: unknown = JSON.parse(text);
    if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
      return answer as Record<string, unknown>;
    }
    return { value: answer };
  } catch {
    return { value: text };
  }
}
