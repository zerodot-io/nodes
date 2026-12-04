// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["topic", "post", "user"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  topic: ["create", "get", "listLatest"],
  post: ["create"],
  user: ["get"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const discourseConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("topic")
      .meta({
        labels: {
          topic: "Topic",
          post: "Post",
          user: "User",
        },
        hints: {
          topic: "Create, get, or list topics",
          post: "Create a post or reply in a topic",
          user: "Get a user by username",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          listLatest: "List Latest",
        },
        hints: {
          create: "Create a new item",
          get: "Get one item by ID or username",
          listLatest: "List latest topics",
        },
      }),
    topicId: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        showWhen: [
          { resource: ["topic"], operation: ["get"] },
          { resource: ["post"], operation: ["create"] },
        ],
        title: "Topic ID",
        description: "The numeric ID of the topic",
        requiredWhenShown: true,
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on("topic", "create"),
        title: "Title",
        description: "The topic title",
        requiredWhenShown: true,
      }),
    raw: z
      .string()
      .optional()
      .meta({
        ...on(["topic", "post"], "create"),
        ui: "textarea",
        title: "Content",
        description: "The post content in Markdown",
        requiredWhenShown: true,
      }),
    category: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on("topic", "create"),
        title: "Category ID",
        description: "Optional numeric category ID for the new topic",
      }),
    tags: z
      .string()
      .optional()
      .meta({
        ...on("topic", "create"),
        title: "Tags",
        description: "Optional comma-separated tags for the new topic",
      }),
    username: z
      .string()
      .optional()
      .meta({
        ...on("user", "get"),
        title: "Username",
        description: "The Discourse username",
        requiredWhenShown: true,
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
    if (config.resource === "topic" && config.operation === "create") {
      if (!config.title?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["title"],
          message: "Topic create needs a title",
        });
      }
      if (!config.raw?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["raw"],
          message: "Topic create needs content",
        });
      }
    }
    if (config.resource === "post" && config.operation === "create" && !config.raw?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["raw"],
        message: "Post create needs content",
      });
    }
  });

export type DiscourseConfig = z.output<typeof discourseConfig>;
