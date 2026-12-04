// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["row"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  row: ["getMany", "get", "create", "update", "delete"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const supabaseConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("row")
      .meta({
        labels: { row: "Row" },
        hints: { row: "Read, create, update, or delete rows in a table" },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getMany")
      .meta({
        labels: {
          getMany: "Get Many",
          get: "Get",
          create: "Create",
          update: "Update",
          delete: "Delete",
        },
        hints: {
          getMany: "Get rows from a table",
          get: "Get rows matching filters (usually with a limit of 1)",
          create: "Insert rows into a table",
          update: "Update rows matching filters",
          delete: "Delete rows matching filters",
        },
      }),
    table: z.string().default("").meta({
      title: "Table",
      description: "The table name, such as users or posts",
    }),
    select: z
      .string()
      .default("*")
      .meta({
        ...on("row", "getMany", "get", "create", "update", "delete"),
        title: "Select",
        description: 'Columns to return, such as "*" or "id,name,email"',
      }),
    filters: z
      .string()
      .optional()
      .meta({
        ...on("row", "getMany", "get", "update", "delete"),
        title: "Filters",
        description:
          'PostgREST filters as query parameters, such as "id=eq.1" or "status=eq.active&age=gt.18". Required for Update and Delete',
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(1000)
      .optional()
      .meta({
        ...on("row", "getMany", "get"),
        title: "Limit",
        description: "Maximum number of rows to return",
      }),
    order: z
      .string()
      .optional()
      .meta({
        ...on("row", "getMany", "get"),
        title: "Order",
        description: 'Sort order, such as "created_at.desc" or "name.asc"',
      }),
    data: z
      .string()
      .optional()
      .meta({
        ...on("row", "create", "update"),
        ui: "textarea",
        title: "Data",
        description:
          "JSON body to send. Use a JSON object for a single row, or a JSON array for multiple rows",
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

export type SupabaseConfig = z.output<typeof supabaseConfig>;
