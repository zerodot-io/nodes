// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["function"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  function: ["runQuery", "runMutation", "runAction"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const convexConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("function")
      .meta({
        labels: { function: "Function" },
        hints: { function: "Run a Convex query, mutation, or action" },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("runQuery")
      .meta({
        labels: {
          runQuery: "Run Query",
          runMutation: "Run Mutation",
          runAction: "Run Action",
        },
        hints: {
          runQuery: "Run a Convex query function",
          runMutation: "Run a Convex mutation function",
          runAction: "Run a Convex action function",
        },
      }),
    path: z
      .string()
      .default("")
      .meta({
        ...on("function", "runQuery", "runMutation", "runAction"),
        title: "Function Path",
        description: 'The Convex function path, such as "messages:list"',
        requiredWhenShown: true,
      }),
    args: z
      .union([z.record(z.string(), z.unknown()), z.string()])
      .default({})
      .meta({
        ...on("function", "runQuery", "runMutation", "runAction"),
        ui: "textarea",
        title: "Arguments",
        description: "JSON object of arguments to pass to the function",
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

export type ConvexConfig = z.output<typeof convexConfig>;
