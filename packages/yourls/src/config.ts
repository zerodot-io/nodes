// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["url", "db"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  url: ["shorten", "expand", "stats"],
  db: ["stats"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const yourlsConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("url")
      .meta({
        labels: {
          url: "URL",
          db: "Database",
        },
        hints: {
          url: "Shorten, expand, or inspect a short URL",
          db: "Read global database statistics",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("shorten")
      .meta({
        labels: {
          shorten: "Shorten",
          expand: "Expand",
          stats: "Get Stats",
        },
        hints: {
          shorten: "Create a short URL for a long URL",
          expand: "Get the long URL for a short URL",
          stats: "Get statistics",
        },
      }),
    url: z
      .string()
      .optional()
      .meta({
        ...on("url", "shorten"),
        title: "URL",
        description: "The long URL to shorten",
        requiredWhenShown: true,
      }),
    shorturl: z
      .string()
      .optional()
      .meta({
        ...on("url", "expand", "stats"),
        title: "Short URL",
        description: "The short URL or keyword to look up",
        requiredWhenShown: true,
      }),
    keyword: z
      .string()
      .optional()
      .meta({
        ...on("url", "shorten"),
        title: "Keyword",
        description: "Optional custom keyword for the short URL",
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on("url", "shorten"),
        title: "Title",
        description: "Optional title for the link",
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

export type YourlsConfig = z.output<typeof yourlsConfig>;
