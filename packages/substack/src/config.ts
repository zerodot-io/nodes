// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["publication", "post"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  publication: ["get"],
  post: ["getMany"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const substackConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("publication")
      .meta({
        labels: {
          publication: "Publication",
          post: "Post",
        },
        hints: {
          publication: "Read publication metadata from a public Substack RSS feed",
          post: "Read recent posts from a public Substack RSS feed",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("get")
      .meta({
        labels: {
          get: "Get",
          getMany: "Get Many",
        },
        hints: {
          get: "Get publication metadata",
          getMany: "List recent posts",
        },
      }),
    publicationUrl: z.string().default("").meta({
      title: "Publication URL",
      description:
        "Substack publication URL or custom domain, for example https://example.substack.com",
    }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .default(20)
      .meta({
        ...on("post", "getMany"),
        title: "Limit",
        description: "Maximum number of recent posts to return",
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

export type SubstackConfig = z.output<typeof substackConfig>;
