// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["worksheet", "table", "range"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  worksheet: ["list", "getUsedRange", "add"],
  table: ["list", "listRows", "addRows"],
  range: ["get", "update"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

const twoD = z.array(z.array(z.unknown()));

export const microsoftExcelConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("worksheet")
      .meta({
        labels: {
          worksheet: "Worksheet",
          table: "Table",
          range: "Range",
        },
        hints: {
          worksheet: "List worksheets, read used ranges, or add a worksheet",
          table: "List tables, read rows, or add rows",
          range: "Read or update a cell range",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          getUsedRange: "Get Used Range",
          add: "Add",
          listRows: "List Rows",
          addRows: "Add Rows",
          get: "Get",
          update: "Update",
        },
        hints: {
          list: "List worksheets or tables in the workbook",
          getUsedRange: "Read the used range of a worksheet",
          add: "Add a worksheet or rows to a table",
          listRows: "List rows in a table",
          addRows: "Add rows to a table",
          get: "Read a range of cells",
          update: "Update values in a range of cells",
        },
      }),
    itemId: z.string().optional().meta({
      title: "Workbook Item ID",
      description: "The drive item ID of the workbook. Use this or Item Path",
    }),
    workbookId: z.string().optional().meta({
      title: "Workbook ID",
      description: "Alias for Workbook Item ID",
    }),
    itemPath: z.string().optional().meta({
      title: "Item Path",
      description: "Path to the workbook in OneDrive, for example /Documents/book.xlsx",
    }),
    worksheet: z
      .string()
      .optional()
      .meta({
        ...on(["worksheet", "range"], "getUsedRange", "get", "update"),
        title: "Worksheet",
        description: "Worksheet name or ID",
        requiredWhenShown: true,
      }),
    worksheetForTable: z
      .string()
      .optional()
      .meta({
        ...on("table", "list"),
        title: "Worksheet",
        description: "Optional worksheet name or ID to list tables from",
      }),
    table: z
      .string()
      .optional()
      .meta({
        ...on("table", "listRows", "addRows"),
        title: "Table",
        description: "Table name or ID",
        requiredWhenShown: true,
      }),
    range: z
      .string()
      .optional()
      .meta({
        ...on("range", "get", "update"),
        title: "Range",
        description: "A1 range address, for example A1:B2",
        requiredWhenShown: true,
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on("worksheet", "add"),
        title: "Name",
        description: "Optional name for the new worksheet",
      }),
    valuesOnly: z
      .boolean()
      .default(false)
      .meta({
        ...on("worksheet", "getUsedRange"),
        title: "Values Only",
        description: "Return only cell values, without formatting or formulas",
      }),
    values: twoD.optional().meta({
      ...on(["range", "table"], "update", "addRows"),
      title: "Values",
      description: "2D array of cell values, for example [[1, 2], [3, 4]]",
      requiredWhenShown: true,
    }),
    top: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .optional()
      .meta({
        ...on("table", "listRows"),
        title: "Top",
        description: "Maximum number of rows to return per page",
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...on("table", "listRows"),
        title: "Return All",
        description: "Fetch all pages of rows",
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
    const itemId = config.itemId?.trim() || config.workbookId?.trim();
    const itemPath = config.itemPath?.trim();
    if (!itemId && !itemPath) {
      context.addIssue({
        code: "custom",
        path: ["itemId"],
        message: "Provide either Workbook Item ID or Item Path",
      });
    }

    const op = `${config.resource}.${config.operation}`;
    const need = (value: string | undefined, path: string, label: string) => {
      if (!value?.trim()) {
        context.addIssue({ code: "custom", path: [path], message: `${op} needs "${label}"` });
      }
    };

    if (config.resource === "worksheet" && config.operation === "getUsedRange") {
      need(config.worksheet, "worksheet", "worksheet");
    }
    if (config.resource === "range") {
      need(config.worksheet, "worksheet", "worksheet");
      need(config.range, "range", "range");
      if (config.operation === "update" && config.values === undefined) {
        context.addIssue({
          code: "custom",
          path: ["values"],
          message: `${op} needs "values"`,
        });
      }
    }
    if (config.resource === "table") {
      if (config.operation === "listRows" || config.operation === "addRows") {
        need(config.table, "table", "table");
      }
      if (config.operation === "addRows" && config.values === undefined) {
        context.addIssue({
          code: "custom",
          path: ["values"],
          message: `${op} needs "values"`,
        });
      }
    }
  });

export type MicrosoftExcelConfig = z.output<typeof microsoftExcelConfig>;
