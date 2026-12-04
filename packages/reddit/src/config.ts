// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["post", "search", "subreddit", "user"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  post: ["create", "get"],
  search: ["list"],
  subreddit: ["get"],
  user: ["getMe"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const redditConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("post")
      .meta({
        labels: {
          post: "Post",
          search: "Search",
          subreddit: "Subreddit",
          user: "User",
        },
        hints: {
          post: "Create or get posts",
          search: "Search posts",
          subreddit: "Get subreddit information",
          user: "Get user profiles",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          list: "List",
          getMe: "Get Current User",
        },
        hints: {
          create: "Create a post",
          get: "Get one post by ID, or a subreddit by name",
          list: "Search posts",
          getMe: "Get the authenticated user",
        },
      }),
    subreddit: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["post"], operation: ["create"] },
          { resource: ["subreddit"], operation: ["get"] },
        ],
        title: "Subreddit",
        description: "The subreddit name without the r/ prefix",
        requiredWhenShown: true,
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        title: "Title",
        description: "The post title",
        requiredWhenShown: true,
      }),
    kind: z
      .enum(["self", "link"])
      .default("self")
      .meta({
        ...on("post", "create"),
        labels: {
          self: "Text",
          link: "Link",
        },
        title: "Kind",
        description: "The type of post to create",
      }),
    text: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        ui: "textarea",
        title: "Text",
        description: "The body text for a text post",
      }),
    url: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        title: "URL",
        description: "The URL for a link post",
      }),
    postId: z
      .string()
      .optional()
      .meta({
        ...on("post", "get"),
        title: "Post ID",
        description: "The post ID without the t3_ prefix",
        requiredWhenShown: true,
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on("search", "list"),
        title: "Query",
        description: "The search query",
        requiredWhenShown: true,
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .default(25)
      .meta({
        ...on("search", "list"),
        title: "Limit",
        description: "Number of results to return (1-100)",
      }),
    sort: z
      .enum(["relevance", "hot", "top", "new", "comments"])
      .default("relevance")
      .meta({
        ...on("search", "list"),
        title: "Sort",
        description: "How to sort search results",
      }),
    time: z
      .enum(["hour", "day", "week", "month", "year", "all"])
      .default("all")
      .meta({
        ...on("search", "list"),
        title: "Time",
        description: "Time window for search results",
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

export type RedditConfig = z.output<typeof redditConfig>;
