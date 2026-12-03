// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["post", "user", "search"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  post: ["create", "delete", "get"],
  user: ["getByUsername", "getMe"],
  search: ["recent"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const xConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("post")
      .meta({
        labels: {
          post: "Post",
          user: "User",
          search: "Search",
        },
        hints: {
          post: "Create, get, or delete posts",
          user: "Get user profiles",
          search: "Search recent posts",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          delete: "Delete",
          get: "Get",
          getByUsername: "Get by Username",
          getMe: "Get Current User",
          recent: "Search Recent Posts",
        },
        hints: {
          create: "Create a post",
          delete: "Delete a post",
          get: "Get one post by ID",
          getByUsername: "Get a user profile by username",
          getMe: "Get the authenticated user (requires a user-context OAuth 2.0 token)",
          recent: "Search posts from the last 7 days",
        },
      }),
    text: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        ui: "textarea",
        title: "Text",
        description: "The post text. X allows up to 280 characters for most accounts",
        requiredWhenShown: true,
      }),
    postId: z
      .string()
      .optional()
      .meta({
        ...on("post", "get", "delete"),
        title: "Post ID",
        description: "The ID of the post",
        requiredWhenShown: true,
      }),
    username: z
      .string()
      .optional()
      .meta({
        ...on("user", "getByUsername"),
        title: "Username",
        description: "The username without @",
        requiredWhenShown: true,
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on("search", "recent"),
        title: "Query",
        description: "The search query. X search operators are supported",
        requiredWhenShown: true,
      }),
    maxResults: z
      .number()
      .int()
      .min(10)
      .max(100)
      .default(10)
      .meta({
        ...on("search", "recent"),
        title: "Max Results",
        description: "Number of results per page (10-100)",
      }),
    nextToken: z
      .string()
      .optional()
      .meta({
        ...on("search", "recent"),
        title: "Next Token",
        description: "Pagination token from a previous search response",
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
  });

export type XConfig = z.output<typeof xConfig>;
