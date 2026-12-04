// SPDX-License-Identifier: AGPL-3.0-only
import type { KarakeepAccess, KarakeepRequest } from "./api";
import { callKarakeep, collectCursorPages } from "./api";
import type { KarakeepConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Karakeep ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** Parse tags from textarea input: one per line or comma-separated. */
export function parseTagsInput(
  value: string | undefined,
  operation: string,
): Array<Record<string, string>> {
  const raw = need(value, "tagsInput", operation);
  const parts = raw
    .split(/[\n,]+/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
  if (parts.length === 0) {
    throw new Error(`Karakeep ${operation} needs at least one tag`);
  }
  return parts.map((part): Record<string, string> => {
    if (part.toLowerCase().startsWith("id:")) {
      const tagId = part.slice(3).trim();
      if (!tagId) throw new Error(`Karakeep ${operation} has an empty tag ID`);
      return { tagId };
    }
    return { tagName: part };
  });
}

/** The Karakeep API request for one operation, without the network. */
export function buildRequest(config: KarakeepConfig): KarakeepRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "bookmark.list": {
      const query: Record<string, string | number | boolean | undefined> = {};
      if (config.archived !== undefined) query.archived = config.archived;
      if (config.favourited !== undefined) query.favourited = config.favourited;
      if (config.sortOrder) query.sortOrder = config.sortOrder;
      if (config.limit !== undefined) query.limit = config.limit;
      if (optionalString(config.cursor)) query.cursor = optionalString(config.cursor);
      if (config.includeContent) query.includeContent = true;
      return { method: "GET", path: "/bookmarks", query };
    }
    case "bookmark.search": {
      const query: Record<string, string | number | boolean | undefined> = {
        q: need(config.q, "q", op),
      };
      if (config.searchMode) query.searchMode = config.searchMode;
      if (config.sortOrder) query.sortOrder = config.sortOrder;
      if (config.limit !== undefined) query.limit = config.limit;
      if (optionalString(config.cursor)) query.cursor = optionalString(config.cursor);
      if (config.includeContent) query.includeContent = true;
      return { method: "GET", path: "/bookmarks/search", query };
    }
    case "bookmark.get": {
      const query: Record<string, string | number | boolean | undefined> = {};
      if (config.includeContent) query.includeContent = true;
      return {
        method: "GET",
        path: `/bookmarks/${id(config.bookmarkId, "bookmarkId", op)}`,
        query,
      };
    }
    case "bookmark.create": {
      const body: Record<string, unknown> = {};
      if (config.bookmarkType === "text") {
        body.type = "text";
        body.text = need(config.text, "text", op);
        const sourceUrl = optionalString(config.sourceUrl);
        if (sourceUrl !== undefined) body.sourceUrl = sourceUrl;
      } else {
        body.type = "link";
        body.url = need(config.url, "url", op);
      }
      const title = optionalString(config.title);
      if (title !== undefined) body.title = title;
      const note = optionalString(config.note);
      if (note !== undefined) body.note = note;
      return { method: "POST", path: "/bookmarks", body };
    }
    case "bookmark.delete":
      return {
        method: "DELETE",
        path: `/bookmarks/${id(config.bookmarkId, "bookmarkId", op)}`,
      };

    case "list.list":
      return { method: "GET", path: "/lists" };
    case "list.create": {
      const body: Record<string, unknown> = {
        name: need(config.name, "name", op),
        icon: need(config.icon, "icon", op),
      };
      const description = optionalString(config.description);
      if (description !== undefined) body.description = description;
      if (config.listType) body.type = config.listType;
      const query = optionalString(config.query);
      if (query !== undefined) body.query = query;
      return { method: "POST", path: "/lists", body };
    }
    case "list.getBookmarks": {
      const query: Record<string, string | number | boolean | undefined> = {};
      if (config.limit !== undefined) query.limit = config.limit;
      if (optionalString(config.cursor)) query.cursor = optionalString(config.cursor);
      return {
        method: "GET",
        path: `/lists/${id(config.listId, "listId", op)}/bookmarks`,
        query,
      };
    }
    case "list.addBookmark":
      return {
        method: "PUT",
        path: `/lists/${id(config.listId, "listId", op)}/bookmarks/${id(config.bookmarkId, "bookmarkId", op)}`,
      };
    case "list.removeBookmark":
      return {
        method: "DELETE",
        path: `/lists/${id(config.listId, "listId", op)}/bookmarks/${id(config.bookmarkId, "bookmarkId", op)}`,
      };

    case "tag.list": {
      const query: Record<string, string | number | boolean | undefined> = {};
      const nameContains = optionalString(config.nameContains);
      if (nameContains !== undefined) query.nameContains = nameContains;
      const sort = optionalString(config.sort);
      if (sort !== undefined) query.sort = sort;
      const attachedBy = optionalString(config.attachedBy);
      if (attachedBy !== undefined) query.attachedBy = attachedBy;
      if (config.limit !== undefined) query.limit = config.limit;
      if (optionalString(config.cursor)) query.cursor = optionalString(config.cursor);
      return { method: "GET", path: "/tags", query };
    }
    case "tag.attachToBookmark":
      return {
        method: "POST",
        path: `/bookmarks/${id(config.bookmarkId, "bookmarkId", op)}/tags`,
        body: { tags: parseTagsInput(config.tagsInput, op) },
      };
    case "tag.detachFromBookmark":
      return {
        method: "DELETE",
        path: `/bookmarks/${id(config.bookmarkId, "bookmarkId", op)}/tags`,
        body: { tags: parseTagsInput(config.tagsInput, op) },
      };
  }

  throw new Error(`Unknown Karakeep operation "${op}"`);
}

type ExecuteOptions = { signal: AbortSignal };

/** Execute a config, handling cursor pagination for list/search operations. */
export async function executeRequest(
  access: KarakeepAccess,
  config: KarakeepConfig,
  options: ExecuteOptions,
): Promise<unknown> {
  const request = buildRequest(config);
  const op = `${config.resource}.${config.operation}`;
  const callOptions = { signal: options.signal, timeoutMs: config.timeoutMs };

  if (op === "bookmark.list" || op === "bookmark.search" || op === "list.getBookmarks") {
    const page = await collectCursorPages<unknown>(access, request, "bookmarks", op, {
      ...callOptions,
      returnAll: config.returnAll,
      limit: config.limit,
    });
    return { bookmarks: page.items, nextCursor: page.nextCursor };
  }

  if (op === "tag.list") {
    const page = await collectCursorPages<unknown>(access, request, "tags", op, {
      ...callOptions,
      returnAll: config.returnAll,
      limit: config.limit,
    });
    return { tags: page.items, nextCursor: page.nextCursor };
  }

  return await callKarakeep(access, request, callOptions);
}
