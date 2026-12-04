// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["stats", "blocking", "queries"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  stats: ["getSummary", "getRecentBlocked"],
  blocking: ["getStatus", "enable", "disable"],
  queries: ["getRecent"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const piholeConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("stats")
      .meta({
        labels: {
          stats: "Stats",
          blocking: "Blocking",
          queries: "Queries",
        },
        hints: {
          stats: "Get Pi-hole summary or recently blocked domains",
          blocking: "Check or change blocking status",
          queries: "Get recent queries from the query log",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getSummary")
      .meta({
        labels: {
          getSummary: "Get Summary",
          getRecentBlocked: "Get Recent Blocked",
          getStatus: "Get Status",
          enable: "Enable",
          disable: "Disable",
          getRecent: "Get Recent",
        },
        hints: {
          getSummary: "Get Pi-hole activity summary",
          getRecentBlocked: "Get most recently blocked domains",
          getStatus: "Get current blocking status",
          enable: "Enable blocking",
          disable: "Disable blocking",
          getRecent: "Get recent queries from the log",
        },
      }),
    count: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .meta({
        ...on("stats", "getRecentBlocked"),
        title: "Count",
        description: "Number of recently blocked domains to return",
      }),
    timer: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on("blocking", "disable"),
        title: "Timer (seconds)",
        description: "Optional number of seconds before blocking is re-enabled",
      }),
    length: z
      .number()
      .int()
      .min(1)
      .max(10000)
      .optional()
      .meta({
        ...on("queries", "getRecent"),
        title: "Length",
        description: "Number of recent queries to return. Leave empty to use the Pi-hole default",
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

export type PiholeConfig = z.output<typeof piholeConfig>;
