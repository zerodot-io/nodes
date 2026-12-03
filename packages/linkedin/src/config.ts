// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["post", "user"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  post: ["create", "delete"],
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

export const linkedinConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("post")
      .meta({
        labels: {
          post: "Post",
          user: "User",
        },
        hints: {
          post: "Create or delete posts",
          user: "Get profile information",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          delete: "Delete",
          getMe: "Get Current User",
        },
        hints: {
          create: "Create a post",
          delete: "Delete a post",
          getMe: "Get the authenticated member profile",
        },
      }),
    author: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        title: "Author",
        description: "The author URN, for example urn:li:person:...",
        requiredWhenShown: true,
      }),
    text: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        ui: "textarea",
        title: "Text",
        description: "The post text",
        requiredWhenShown: true,
      }),
    postUrn: z
      .string()
      .optional()
      .meta({
        ...on("post", "delete"),
        title: "Post URN",
        description: "The full post URN, for example urn:li:share:... or urn:li:ugcPost:...",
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
  });

export type LinkedInConfig = z.output<typeof linkedinConfig>;
