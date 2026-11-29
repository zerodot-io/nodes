// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const BUFFER_CREDENTIAL = "buffer.apiKey";
export const BUFFER_API = "https://api.buffer.com";

/** The most items that "return all" collects. A node output has a size limit too. */
export const MAX_ITEMS = 5000;
/** The most items that Buffer gives in one page. */
const PAGE_SIZE = 100;

export type BufferAccess = { token: string; baseUrl: string };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The token and the API address of a Buffer credential. */
export function bufferAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): BufferAccess {
  if (!credential || credential.type !== BUFFER_CREDENTIAL) {
    throw new Error("The node needs a Buffer credential");
  }
  const token = text(credential.data.apiKey);
  if (!token) throw new Error('The credential has no "apiKey"');
  const base = text(credential.data.server) ?? BUFFER_API;
  return { token, baseUrl: base.replace(/\/+$/, "") };
}

/** One GraphQL call. `query` is the text of a query or a mutation. */
export type BufferRequest = {
  query: string;
  variables?: Record<string, unknown>;
  /** The path in `data` to the result, with dots, for example `account` or `posts`. */
  result: string;
  /**
   * A list with cursors. The query must take `$first: Int` and `$after: String`, and the result
   * must have `edges { node }` and `pageInfo { hasNextPage endCursor }`.
   */
  connection?: boolean;
  /** Keep only this path of the result, for example `organizations` of the account. */
  pick?: string;
  /** The answer is a union. A typed error in `data` then becomes an error of the node. */
  typed?: boolean;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

type GraphqlAnswer = {
  data?: Record<string, unknown> | null;
  errors?: { message?: string; extensions?: { code?: string } }[];
};

/** The value at a path with dots, for example `account.organizations`. */
export function at(data: unknown, path: string): unknown {
  let value: unknown = data;
  for (const key of path.split(".")) {
    if (typeof value !== "object" || value === null) return undefined;
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

/** One call. Returns `data`. The error text never has the token. */
export async function callBuffer(
  access: BufferAccess,
  request: Pick<BufferRequest, "query" | "variables">,
  options: CallOptions,
): Promise<Record<string, unknown>> {
  const response = await fetch(access.baseUrl, {
    method: "POST",
    headers: {
      authorization: `Bearer ${access.token}`,
      accept: "application/json",
      "content-type": "application/json",
      "user-agent": "zerodot",
    },
    body: JSON.stringify({ query: request.query, variables: request.variables ?? {} }),
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  const answer = (await response.json().catch(() => null)) as GraphqlAnswer | null;
  if (!response.ok || (answer?.errors && answer.errors.length > 0)) {
    const message =
      answer?.errors
        ?.map((error) => error.message)
        .filter(Boolean)
        .join("; ") || "no message";
    const hint =
      response.status === 401
        ? " Check the API key."
        : response.status === 429
          ? " The rate limit is reached. Try again later."
          : "";
    throw new Error(`Buffer request failed (${response.status}): ${message}.${hint}`);
  }
  if (!answer?.data) throw new Error("Buffer sent no data");
  return answer.data;
}

/**
 * Buffer answers a mutation error with HTTP 200 and an object in `data` that has a `message`.
 * Every mutation asks for `... on MutationError { message }`, so a typed error has a message.
 */
export function throwTypedError(value: unknown): void {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return;
  const record = value as { message?: unknown; errors?: unknown; __typename?: unknown };
  if (typeof record.message !== "string") return;
  const details = Array.isArray(record.errors)
    ? record.errors
        .map((error) => (error as { message?: unknown } | null)?.message)
        .filter((message): message is string => typeof message === "string")
    : [];
  const kind = typeof record.__typename === "string" ? ` (${record.__typename})` : "";
  throw new Error(`Buffer refused the request${kind}: ${[record.message, ...details].join("; ")}`);
}

type Page = {
  edges?: { node?: unknown }[] | null;
  pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
};

/** A list. Follows the cursors until it has `limit` items, or all items when `limit` is null. */
export async function callBufferList(
  access: BufferAccess,
  request: BufferRequest,
  limit: number | null,
  options: CallOptions,
): Promise<unknown[]> {
  const wanted = Math.min(limit ?? MAX_ITEMS, MAX_ITEMS);
  const items: unknown[] = [];
  let after: string | null = null;
  while (items.length < wanted) {
    const data = await callBuffer(
      access,
      {
        query: request.query,
        variables: {
          ...request.variables,
          first: Math.min(PAGE_SIZE, wanted - items.length),
          after,
        },
      },
      options,
    );
    const page = at(data, request.result) as Page | undefined;
    if (!page || !Array.isArray(page.edges)) {
      throw new Error(`Buffer sent no list for "${request.result}"`);
    }
    for (const edge of page.edges) items.push(edge.node);
    if (!page.pageInfo?.hasNextPage || !page.pageInfo.endCursor) break;
    after = page.pageInfo.endCursor;
  }
  return items.slice(0, wanted);
}
