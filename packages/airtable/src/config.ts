// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["record"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  record: ["list", "get", "create", "update", "delete"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const airtableConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("record")
      .meta({
        labels: {
          record: "Record",
        },
        hints: {
          record: "List, get, create, update, and delete records",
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
          list: "List records in a table",
          get: "Get a record by ID",
          create: "Create a record",
          update: "Update a record",
          delete: "Delete a record",
        },
      }),
    baseId: z
      .string()
      .optional()
      .meta({
        ...on("record", "list", "get", "create", "update", "delete"),
        title: "Base ID",
        description: "The Airtable base ID, for example appXXXXXXXXXXXXXX",
        requiredWhenShown: true,
      }),
    tableIdOrName: z
      .string()
      .optional()
      .meta({
        ...on("record", "list", "get", "create", "update", "delete"),
        title: "Table ID or Name",
        description: "The table ID or name in the base",
        requiredWhenShown: true,
      }),
    recordId: z
      .string()
      .optional()
      .meta({
        ...on("record", "get", "update", "delete"),
        title: "Record ID",
        description: "The record ID, for example recXXXXXXXXXXXXXX",
        requiredWhenShown: true,
      }),
    fields: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...on("record", "create", "update"),
        title: "Fields",
        description: "The field values to set on the record, keyed by field name or ID",
        requiredWhenShown: true,
      }),
    selectFields: z
      .array(z.string())
      .optional()
      .meta({
        ...on("record", "list"),
        title: "Fields",
        description: "Only return these fields. Leave empty to return all fields",
      }),
    filterByFormula: z
      .string()
      .optional()
      .meta({
        ...on("record", "list"),
        title: "Filter by Formula",
        description: "An Airtable formula to filter records",
      }),
    view: z
      .string()
      .optional()
      .meta({
        ...on("record", "list"),
        title: "View",
        description: "The name or ID of a view in the table",
      }),
    sort: z
      .string()
      .optional()
      .meta({
        ...on("record", "list"),
        title: "Sort",
        description:
          'Optional sort specification as a JSON string, for example [{"field":"Name","direction":"asc"}]',
      }),
    maxRecords: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on("record", "list"),
        title: "Max Records",
        description: "Maximum total number of records Airtable should return",
      }),
    pageSize: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .meta({
        ...on("record", "list"),
        title: "Page Size",
        description: "Number of records per page, up to 100",
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...on("record", "list"),
        title: "Return All",
        description: "Whether to fetch all pages until there are no more records",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(100)
      .meta({
        ...on("record", "list"),
        title: "Limit",
        description: "Maximum number of records to return when Return All is enabled",
      }),
    typecast: z
      .boolean()
      .default(false)
      .meta({
        ...on("record", "create", "update"),
        title: "Typecast",
        description: "Automatically convert string values to the appropriate field types",
      }),
    returnFieldsByFieldId: z
      .boolean()
      .default(false)
      .meta({
        ...on("record", "list", "get", "create", "update"),
        title: "Return Fields by Field ID",
        description: "Return fields keyed by field ID instead of field name",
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
    if (config.resource === "record") {
      if (!config.baseId?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["baseId"],
          message: `Record ${config.operation} needs a base ID`,
        });
      }
      if (!config.tableIdOrName?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["tableIdOrName"],
          message: `Record ${config.operation} needs a table ID or name`,
        });
      }
    }
    if (["get", "update", "delete"].includes(config.operation) && !config.recordId?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["recordId"],
        message: `Record ${config.operation} needs a record ID`,
      });
    }
    if (["create", "update"].includes(config.operation) && config.fields === undefined) {
      context.addIssue({
        code: "custom",
        path: ["fields"],
        message: `Record ${config.operation} needs fields`,
      });
    }
  });

export type AirtableConfig = z.output<typeof airtableConfig>;
