// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["bookmark", "list", "tag"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  bookmark: ["list", "search", "get", "create", "delete"],
  list: ["list", "create", "getBookmarks", "addBookmark", "removeBookmark"],
  tag: ["list", "attachToBookmark", "detachFromBookmark"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const karakeepConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("bookmark")
      .meta({
        labels: {
          bookmark: "Bookmark",
          list: "List",
          tag: "Tag",
        },
        hints: {
          bookmark: "Create, search, get, list, or delete bookmarks",
          list: "Create and manage lists and their bookmarks",
          tag: "List tags or attach and detach them from bookmarks",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          search: "Search",
          get: "Get",
          create: "Create",
          delete: "Delete",
          getBookmarks: "Get Bookmarks",
          addBookmark: "Add Bookmark",
          removeBookmark: "Remove Bookmark",
          attachToBookmark: "Attach to Bookmark",
          detachFromBookmark: "Detach from Bookmark",
        },
        hints: {
          list: "List items",
          search: "Search bookmarks",
          get: "Get one item",
          create: "Create a new item",
          delete: "Delete an item",
          getBookmarks: "List bookmarks in a list",
          addBookmark: "Add a bookmark to a list",
          removeBookmark: "Remove a bookmark from a list",
          attachToBookmark: "Attach tags to a bookmark",
          detachFromBookmark: "Detach tags from a bookmark",
        },
      }),
    bookmarkId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["bookmark"], operation: ["get", "delete"] },
          { resource: ["list"], operation: ["addBookmark", "removeBookmark"] },
          { resource: ["tag"], operation: ["attachToBookmark", "detachFromBookmark"] },
        ],
        title: "Bookmark ID",
        description: "The bookmark ID",
        requiredWhenShown: true,
      }),
    listId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["list"], operation: ["getBookmarks", "addBookmark", "removeBookmark"] },
        ],
        title: "List ID",
        description: "The list ID",
        requiredWhenShown: true,
      }),
    tagId: z.string().optional().meta({
      title: "Tag ID",
      description: "The tag ID",
    }),
    nameContains: z
      .string()
      .optional()
      .meta({
        ...on("tag", "list"),
        title: "Name Contains",
        description: "Filter tags by name",
      }),
    sort: z
      .string()
      .optional()
      .meta({
        ...on("tag", "list"),
        title: "Sort",
        description: "Sort tags, for example name or -name",
      }),
    attachedBy: z
      .string()
      .optional()
      .meta({
        ...on("tag", "list"),
        title: "Attached By",
        description: "Filter by who attached the tag",
      }),
    q: z
      .string()
      .optional()
      .meta({
        ...on("bookmark", "search"),
        title: "Query",
        description: "Search query",
        requiredWhenShown: true,
      }),
    searchMode: z
      .enum(["fts", "semantic", "hybrid"])
      .default("hybrid")
      .meta({
        ...on("bookmark", "search"),
        title: "Search Mode",
        description: "How to search bookmarks",
        labels: {
          fts: "Full Text",
          semantic: "Semantic",
          hybrid: "Hybrid",
        },
      }),
    archived: z
      .boolean()
      .optional()
      .meta({
        ...on("bookmark", "list"),
        title: "Archived",
        description: "Filter by archived state",
      }),
    favourited: z
      .boolean()
      .optional()
      .meta({
        ...on("bookmark", "list"),
        title: "Favourited",
        description: "Filter by favourited state",
      }),
    sortOrder: z
      .enum(["asc", "desc"])
      .default("desc")
      .meta({
        ...on("bookmark", "list", "search"),
        title: "Sort Order",
        description: "Sort order for results",
        labels: { asc: "Ascending", desc: "Descending" },
      }),
    includeContent: z
      .boolean()
      .default(false)
      .meta({
        ...on("bookmark", "list", "search", "get"),
        title: "Include Content",
        description: "Include bookmark content in the response",
      }),
    bookmarkType: z
      .enum(["link", "text"])
      .default("link")
      .meta({
        ...on("bookmark", "create"),
        title: "Bookmark Type",
        description: "The type of bookmark to create",
        labels: { link: "Link", text: "Text" },
      }),
    url: z
      .string()
      .optional()
      .meta({
        ...on("bookmark", "create"),
        title: "URL",
        description: "The URL to bookmark. Required for link bookmarks",
      }),
    text: z
      .string()
      .optional()
      .meta({
        ...on("bookmark", "create"),
        ui: "textarea",
        title: "Text",
        description: "The bookmark text. Required for text bookmarks",
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on("bookmark", "create"),
        title: "Title",
        description: "Bookmark title",
      }),
    note: z
      .string()
      .optional()
      .meta({
        ...on("bookmark", "create"),
        ui: "textarea",
        title: "Note",
        description: "Bookmark note",
      }),
    sourceUrl: z
      .string()
      .optional()
      .meta({
        ...on("bookmark", "create"),
        title: "Source URL",
        description: "Source URL for a text bookmark",
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on("list", "create"),
        title: "Name",
        description: "List name",
        requiredWhenShown: true,
      }),
    icon: z
      .string()
      .optional()
      .meta({
        ...on("list", "create"),
        title: "Icon",
        description: "List icon",
        requiredWhenShown: true,
      }),
    description: z
      .string()
      .optional()
      .meta({
        ...on("list", "create"),
        ui: "textarea",
        title: "Description",
        description: "List description",
      }),
    listType: z
      .enum(["manual", "smart"])
      .default("manual")
      .meta({
        ...on("list", "create"),
        title: "List Type",
        description: "Manual or smart list",
        labels: { manual: "Manual", smart: "Smart" },
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on("list", "create"),
        title: "Query",
        description: "Smart list query. Required for smart lists",
      }),
    tagsInput: z
      .string()
      .optional()
      .meta({
        ...on("tag", "attachToBookmark", "detachFromBookmark"),
        ui: "textarea",
        title: "Tags",
        description:
          "Tags, one per line or comma-separated. Use tag names, or IDs prefixed with id:",
        requiredWhenShown: true,
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .meta({
        showWhen: [
          { resource: ["bookmark"], operation: ["list", "search"] },
          { resource: ["list"], operation: ["getBookmarks"] },
          { resource: ["tag"], operation: ["list"] },
        ],
        title: "Limit",
        description: "Maximum number of results to return per page",
      }),
    cursor: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["bookmark"], operation: ["list", "search"] },
          { resource: ["list"], operation: ["getBookmarks"] },
          { resource: ["tag"], operation: ["list"] },
        ],
        title: "Cursor",
        description: "Cursor for the next page of results",
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        showWhen: [
          { resource: ["bookmark"], operation: ["list", "search"] },
          { resource: ["list"], operation: ["getBookmarks"] },
          { resource: ["tag"], operation: ["list"] },
        ],
        title: "Return All",
        description: "Return all pages of results",
      }),
    timeoutMs: z.number().int().min(1).max(300_000).default(30_000),
  })
  .superRefine((config, context) => {
    const operations: readonly string[] = OPERATIONS_OF[config.resource];
    if (!operations.includes(config.operation)) {
      context.addIssue({
        code: "custom",
        path: ["operation"],
        message: `"${config.operation}" is not an operation of "${config.resource}"`,
      });
    }

    const needsBookmarkId =
      (config.resource === "bookmark" && ["get", "delete"].includes(config.operation)) ||
      (config.resource === "list" &&
        ["addBookmark", "removeBookmark"].includes(config.operation)) ||
      (config.resource === "tag" &&
        ["attachToBookmark", "detachFromBookmark"].includes(config.operation));
    if (needsBookmarkId && !config.bookmarkId?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["bookmarkId"],
        message: `"${config.resource}.${config.operation}" needs a bookmark ID`,
      });
    }

    const needsListId =
      config.resource === "list" &&
      ["getBookmarks", "addBookmark", "removeBookmark"].includes(config.operation);
    if (needsListId && !config.listId?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["listId"],
        message: `"${config.resource}.${config.operation}" needs a list ID`,
      });
    }

    if (config.resource === "bookmark" && config.operation === "search" && !config.q?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["q"],
        message: "Bookmark search needs a query",
      });
    }

    if (config.resource === "bookmark" && config.operation === "create") {
      if (config.bookmarkType === "link" && !config.url?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["url"],
          message: "Link bookmarks need a URL",
        });
      }
      if (config.bookmarkType === "text" && !config.text?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["text"],
          message: "Text bookmarks need text",
        });
      }
    }

    if (config.resource === "list" && config.operation === "create") {
      if (!config.name?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["name"],
          message: "List create needs a name",
        });
      }
      if (!config.icon?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["icon"],
          message: "List create needs an icon",
        });
      }
      if (config.listType === "smart" && !config.query?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["query"],
          message: "Smart lists need a query",
        });
      }
    }

    if (
      config.resource === "tag" &&
      ["attachToBookmark", "detachFromBookmark"].includes(config.operation) &&
      !config.tagsInput?.trim()
    ) {
      context.addIssue({
        code: "custom",
        path: ["tagsInput"],
        message: `"tag.${config.operation}" needs at least one tag`,
      });
    }
  });

export type KarakeepConfig = z.output<typeof karakeepConfig>;
