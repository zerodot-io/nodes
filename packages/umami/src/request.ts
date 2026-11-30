// SPDX-License-Identifier: AGPL-3.0-only
import type { Call } from "./api";
import { ENDPOINTS, entryOf, pathKeysOf, type UmamiConfig } from "./config";

export type UmamiRequest = {
  call: Call;
  /** A list with pages. */
  list: boolean;
};

/** A browser user agent. Umami drops the requests of other agents. */
export const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

/** Fields with JSON text. A body has the parsed value. */
const JSON_FIELDS: Record<string, "object" | "array" | "any"> = {
  steps: "array",
  parameters: "object",
  replayConfig: "object",
  data: "object",
  body: "any",
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function json(value: string, name: string): unknown {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`"${name}" must be JSON`);
  }
  const kind = JSON_FIELDS[name];
  if (kind === "array" && !Array.isArray(parsed)) throw new Error(`"${name}" must be a JSON array`);
  if (kind === "object" && !isObject(parsed)) throw new Error(`"${name}" must be a JSON object`);
  return parsed;
}

const isEmpty = (value: unknown): boolean =>
  value === undefined || value === null || (typeof value === "string" && value.trim() === "");

/** Sets a value in a nested object. `a.b` sets `{ a: { b } }`. */
function setPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split(".");
  let node = target;
  for (const part of parts.slice(0, -1)) {
    const next = node[part];
    if (isObject(next)) node = next;
    else {
      const created: Record<string, unknown> = {};
      node[part] = created;
      node = created;
    }
  }
  node[parts[parts.length - 1] ?? path] = value;
}

/** The Umami call for one operation, without the network. */
export function buildRequest(c: UmamiConfig): UmamiRequest {
  const op = `${c.resource}.${c.operation}`;
  const endpoint = ENDPOINTS[c.resource]?.[c.operation];
  if (!endpoint) throw new Error(`Umami has no operation "${op}"`);
  const values: Record<string, unknown> = c;

  const need = (key: string): unknown => {
    const value = values[key];
    if (isEmpty(value)) throw new Error(`Umami ${op} needs "${key}"`);
    return typeof value === "string" ? value.trim() : value;
  };

  // The path. An ID is encoded so it cannot change the path.
  let path = endpoint.path;
  for (const key of pathKeysOf(endpoint.path)) {
    path = path.replace(`{${key}}`, encodeURIComponent(String(need(key))));
  }

  // The query.
  const query: Record<string, unknown> = {};
  if (endpoint.range || endpoint.filters) Object.assign(query, c.dateRange);
  if (endpoint.filters) Object.assign(query, c.filters);
  for (const raw of endpoint.query ?? []) {
    const { target, key, required } = entryOf(raw);
    const value = required ? need(key) : values[key];
    if (!isEmpty(value)) query[target] = typeof value === "string" ? value.trim() : value;
  }

  // The body.
  let body: unknown;
  if (endpoint.raw) {
    body = json(String(need(endpoint.raw)), endpoint.raw);
    if (endpoint.path === "/batch" && !Array.isArray(body)) {
      throw new Error(`Umami ${op} needs a JSON array in "${endpoint.raw}"`);
    }
  } else if (endpoint.body || endpoint.extra) {
    const out: Record<string, unknown> = {};
    for (const raw of endpoint.body ?? []) {
      const { target, key, required } = entryOf(raw);
      const value = required ? need(key) : values[key];
      if (isEmpty(value)) continue;
      const parsed = key in JSON_FIELDS && typeof value === "string" ? json(value, key) : value;
      setPath(out, target, typeof parsed === "string" ? parsed.trim() : parsed);
    }
    for (const [key, value] of Object.entries(endpoint.extra ?? {})) setPath(out, key, value);
    body = out;
  }

  return {
    call: {
      method: endpoint.method,
      path,
      ...(Object.keys(query).length > 0 ? { query } : {}),
      ...(body !== undefined ? { body } : {}),
      ...(endpoint.send ? { send: { userAgent: c.userAgent?.trim() || DEFAULT_USER_AGENT } } : {}),
    },
    list: endpoint.list === true,
  };
}
