// SPDX-License-Identifier: AGPL-3.0-only
import type { SupabaseRequest } from "./api";
import type { SupabaseConfig } from "./config";

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = text(value);
  if (!trimmed) throw new Error(`Supabase ${operation} needs "${name}"`);
  return trimmed;
};

function parseJson(value: string, name: string, operation: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    throw new Error(`Supabase ${operation} needs "${name}" to be valid JSON`);
  }
}

/** The Supabase REST request for one operation, without the network. */
export function buildRequest(config: SupabaseConfig): SupabaseRequest {
  const op = `${config.resource}.${config.operation}`;
  const table = need(config.table, "table", op);
  const select = text(config.select) ?? "*";
  const filter = text(config.filters);

  switch (op) {
    case "row.getMany":
    case "row.get": {
      const query: Record<string, string | number | boolean | undefined> = { select };
      if (config.limit !== undefined) query.limit = config.limit;
      const order = text(config.order);
      if (order) query.order = order;
      return { method: "GET", table, query, filter };
    }
    case "row.create":
      return {
        method: "POST",
        table,
        query: { select },
        body: parseJson(need(config.data, "data", op), "data", op),
        prefer: "return=representation",
      };
    case "row.update":
      return {
        method: "PATCH",
        table,
        query: { select },
        filter,
        body: parseJson(need(config.data, "data", op), "data", op),
        prefer: "return=representation",
      };
    case "row.delete":
      return {
        method: "DELETE",
        table,
        query: { select },
        filter,
        prefer: "return=representation",
      };
  }

  throw new Error(`Unknown Supabase operation "${op}"`);
}
