// SPDX-License-Identifier: AGPL-3.0-only
import type { LoadOptionsContext, LoadOptionsResult } from "@zerodot/node-sdk";
import { callWoo, PAGE_SIZE, wooAccess } from "./api";

const TIMEOUT_MS = 15_000;

/**
 * The names and IDs of the items of a list of the store. The editor shows the name and keeps
 * the ID. The cursor is the page number. WooCommerce searches with `search`.
 */
async function loadNamed(path: string, ctx: LoadOptionsContext): Promise<LoadOptionsResult> {
  const access = wooAccess(ctx.credential);
  const page = Number(ctx.cursor) > 0 ? Number(ctx.cursor) : 1;
  const answer = await callWoo(
    access,
    {
      method: "GET",
      path,
      query: { per_page: PAGE_SIZE, page, search: ctx.search?.trim() || undefined },
    },
    { signal: ctx.signal, timeoutMs: TIMEOUT_MS },
  );
  const items = Array.isArray(answer) ? (answer as { id?: unknown; name?: unknown }[]) : [];
  const options = items
    .filter((item) => typeof item.id === "number")
    .map((item) => ({
      label: typeof item.name === "string" && item.name ? item.name : String(item.id),
      value: String(item.id),
    }));
  return { options, nextCursor: items.length === PAGE_SIZE ? String(page + 1) : null };
}

/** The loaders of the node. Both read the lists of the product catalog. */
export const loaders = {
  categories: (ctx: LoadOptionsContext) => loadNamed("/products/categories", ctx),
  tags: (ctx: LoadOptionsContext) => loadNamed("/products/tags", ctx),
};
