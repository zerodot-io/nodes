// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["dashboard", "alertRule", "query"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  dashboard: ["list", "get"],
  alertRule: ["list", "get"],
  query: ["run"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const signozConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("dashboard")
      .meta({
        labels: {
          dashboard: "Dashboard",
          alertRule: "Alert Rule",
          query: "Query",
        },
        hints: {
          dashboard: "List and get dashboards",
          alertRule: "List and get alert rules",
          query: "Run logs, metrics, or traces queries",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          get: "Get",
          run: "Run",
        },
        hints: {
          list: "Get many items",
          get: "Get one item by ID",
          run: "Run a query",
        },
      }),
    dashboardId: z
      .string()
      .optional()
      .meta({
        ...on("dashboard", "get"),
        title: "Dashboard ID",
        description: "The ID of the dashboard",
        requiredWhenShown: true,
      }),
    alertRuleId: z
      .string()
      .optional()
      .meta({
        ...on("alertRule", "get"),
        title: "Alert Rule ID",
        description: "The ID of the alert rule",
        requiredWhenShown: true,
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on(["dashboard", "alertRule"], "list"),
        title: "Query",
        description: "Optional filter expression supported by the SigNoz list API",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .meta({
        ...on(["dashboard", "alertRule"], "list"),
        title: "Limit",
        description: "Maximum number of items to return",
      }),
    offset: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on(["dashboard", "alertRule"], "list"),
        title: "Offset",
        description: "Number of items to skip before the page",
      }),
    startMs: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("query", "run"),
        title: "Start (ms)",
        description: "Query start time as a Unix timestamp in milliseconds",
        requiredWhenShown: true,
      }),
    endMs: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("query", "run"),
        title: "End (ms)",
        description: "Query end time as a Unix timestamp in milliseconds",
        requiredWhenShown: true,
      }),
    requestType: z
      .enum(["raw", "time_series", "scalar", "trace"])
      .optional()
      .meta({
        ...on("query", "run"),
        title: "Request Type",
        description: "The SigNoz query_range request type",
        requiredWhenShown: true,
        labels: {
          raw: "Raw",
          time_series: "Time Series",
          scalar: "Scalar",
          trace: "Trace",
        },
      }),
    schemaVersion: z
      .string()
      .optional()
      .meta({
        ...on("query", "run"),
        title: "Schema Version",
        description: 'Query schema version, for example "v1"',
      }),
    compositeQuery: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...on("query", "run"),
        title: "Composite Query",
        description:
          "The SigNoz compositeQuery object containing builder, formula, PromQL, or ClickHouse queries",
        requiredWhenShown: true,
        ui: "json",
      }),
    variables: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...on("query", "run"),
        title: "Variables",
        description: "Optional query variables object",
        ui: "json",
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
    if (config.resource === "query" && config.operation === "run") {
      if (config.startMs === undefined) {
        context.addIssue({ code: "custom", path: ["startMs"], message: "Query run needs startMs" });
      }
      if (config.endMs === undefined) {
        context.addIssue({ code: "custom", path: ["endMs"], message: "Query run needs endMs" });
      }
      if (!config.requestType) {
        context.addIssue({
          code: "custom",
          path: ["requestType"],
          message: "Query run needs requestType",
        });
      }
      if (!config.compositeQuery) {
        context.addIssue({
          code: "custom",
          path: ["compositeQuery"],
          message: "Query run needs compositeQuery",
        });
      }
    }
  });

export type SigNozConfig = z.output<typeof signozConfig>;
