// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["row", "table", "field"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  row: ["list", "get", "create", "update", "delete"],
  table: ["list"],
  field: ["list"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const baserowConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("row")
      .meta({
        labels: {
          row: "Row",
          table: "Table",
          field: "Field",
        },
        hints: {
          row: "List, get, create, update, or delete rows",
          table: "List tables in the database",
          field: "List fields in a table",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          get: "Get",
          create: "Create",
          update: "Update",
          delete: "Delete",
        },
        hints: {
          list: "List items",
          get: "Get one row by ID",
          create: "Create a row",
          update: "Update a row",
          delete: "Delete a row",
        },
      }),
    tableId: z
      .number()
      .int()
      .positive()
      .optional()
      .meta({
        ...on(["row", "field"], "list", "get", "create", "update", "delete"),
        title: "Table ID",
        description: "The Baserow table ID",
      }),
    rowId: z
      .number()
      .int()
      .positive()
      .optional()
      .meta({
        ...on("row", "get", "update", "delete"),
        title: "Row ID",
        description: "The Baserow row ID",
      }),
    userFieldNames: z
      .boolean()
      .default(false)
      .meta({
        ...on("row", "list", "get", "create", "update"),
        title: "User Field Names",
        description:
          "Use human-readable field names instead of field_<id> keys in requests and responses",
      }),
    data: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...on("row", "create", "update"),
        title: "Data",
        description:
          "Field keys and values to send. Keys can be field_<id> or names when user field names are enabled",
      }),
    page: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on("row", "list"),
        title: "Page",
        description: "Page number to fetch",
      }),
    size: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .meta({
        ...on("row", "list"),
        title: "Size",
        description:
          "Number of rows per page, up to 200. Empty uses the Baserow default. With Return All, empty uses 200",
      }),
    search: z
      .string()
      .optional()
      .meta({
        ...on("row", "list"),
        title: "Search",
        description: "Search term to filter rows",
      }),
    orderBy: z
      .string()
      .optional()
      .meta({
        ...on("row", "list"),
        title: "Order By",
        description: "Field to order by, for example +field_1 or -field_1",
      }),
    filterType: z
      .string()
      .optional()
      .meta({
        ...on("row", "list"),
        title: "Filter Type",
        description: "How filters are combined, for example AND or OR",
      }),
    viewId: z
      .number()
      .int()
      .positive()
      .optional()
      .meta({
        ...on("row", "list"),
        title: "View ID",
        description: "Limit rows to a specific view",
      }),
    sendWebhookEvents: z
      .boolean()
      .optional()
      .meta({
        ...on("row", "create", "update", "delete"),
        title: "Send Webhook Events",
        description: "Whether Baserow should trigger webhooks for this change",
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...on("row", "list"),
        title: "Return All",
        description: "Fetch all pages until there are no more rows or the limit is reached",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on("row", "list"),
        title: "Limit",
        description: "Maximum total rows to return when Return All is enabled",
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
      return;
    }

    const needsTableId =
      (config.resource === "row" &&
        ["list", "get", "create", "update", "delete"].includes(config.operation)) ||
      (config.resource === "field" && config.operation === "list");
    if (needsTableId && config.tableId === undefined) {
      context.addIssue({
        code: "custom",
        path: ["tableId"],
        message: `"tableId" is required for ${config.resource}.${config.operation}`,
      });
    }

    const needsRowId =
      config.resource === "row" && ["get", "update", "delete"].includes(config.operation);
    if (needsRowId && config.rowId === undefined) {
      context.addIssue({
        code: "custom",
        path: ["rowId"],
        message: `"rowId" is required for ${config.resource}.${config.operation}`,
      });
    }

    const needsData = config.resource === "row" && ["create", "update"].includes(config.operation);
    if (needsData && config.data === undefined) {
      context.addIssue({
        code: "custom",
        path: ["data"],
        message: `"data" is required for ${config.resource}.${config.operation}`,
      });
    }
  });

export type BaserowConfig = z.output<typeof baserowConfig>;
