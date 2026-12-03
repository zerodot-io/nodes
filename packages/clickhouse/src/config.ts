// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["query", "database", "table"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  query: ["execute"],
  database: ["list"],
  table: ["list"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const clickhouseConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("query")
      .meta({
        labels: {
          query: "Query",
          database: "Database",
          table: "Table",
        },
        hints: {
          query: "Execute SQL queries",
          database: "List databases",
          table: "List tables",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("execute")
      .meta({
        labels: {
          execute: "Execute",
          list: "List",
        },
        hints: {
          execute: "Run a SQL query over the HTTP interface",
          list: "List available items",
        },
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on("query", "execute"),
        ui: "textarea",
        title: "Query",
        description: "SQL query to execute (SELECT, INSERT, DDL, and other ClickHouse SQL)",
        requiredWhenShown: true,
      }),
    database: z
      .string()
      .optional()
      .meta({
        ...on(["query", "table"], "execute", "list"),
        title: "Database",
        description: "Optional database name. For table list, filters tables to this database",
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
    if (config.resource === "query" && config.operation === "execute" && !config.query?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["query"],
        message: "Query execute needs a query",
      });
    }
  });

export type ClickHouseConfig = z.output<typeof clickhouseConfig>;
