// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["lead", "contact", "account", "deal"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  lead: ["get", "getAll", "create", "update", "delete", "search"],
  contact: ["get", "getAll", "create", "update", "delete", "search"],
  account: ["get", "getAll", "create", "update", "delete", "search"],
  deal: ["get", "getAll", "create", "update", "delete", "search"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const MODULE_OF: Record<Resource, string> = {
  lead: "Leads",
  contact: "Contacts",
  account: "Accounts",
  deal: "Deals",
};

export const DEFAULT_FIELDS: Record<Resource, string> = {
  lead: "Last_Name,First_Name,Email,Company",
  contact: "Last_Name,First_Name,Email,Account_Name",
  account: "Account_Name,Website,Phone",
  deal: "Deal_Name,Stage,Amount,Closing_Date",
};

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

const recordFields = z.record(z.string(), z.unknown()).meta({
  ui: "fields",
  title: "Fields",
  description: "Record fields to send to Zoho CRM. Use Zoho API field names",
});

export const zohoCrmConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("lead")
      .meta({
        labels: {
          lead: "Lead",
          contact: "Contact",
          account: "Account",
          deal: "Deal",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getAll")
      .meta({
        labels: {
          get: "Get",
          getAll: "Get Many",
          create: "Create",
          update: "Update",
          delete: "Delete",
          search: "Search",
        },
        hints: {
          get: "Get a record by ID",
          getAll: "Get many records",
          create: "Create a record",
          update: "Update a record by ID",
          delete: "Delete records by ID",
          search: "Search records",
        },
      }),
    id: z
      .string()
      .optional()
      .meta({
        ...on({
          lead: ["get", "update"],
          contact: ["get", "update"],
          account: ["get", "update"],
          deal: ["get", "update"],
        }),
        title: "Record ID",
        description: "The Zoho CRM record ID",
        requiredWhenShown: true,
      }),
    ids: z
      .string()
      .optional()
      .meta({
        ...on({
          lead: ["delete"],
          contact: ["delete"],
          account: ["delete"],
          deal: ["delete"],
        }),
        title: "Record IDs",
        description: "Record IDs to delete, separated by commas",
        requiredWhenShown: true,
      }),
    fields: z
      .string()
      .optional()
      .meta({
        ...on({
          lead: ["getAll"],
          contact: ["getAll"],
          account: ["getAll"],
          deal: ["getAll"],
        }),
        title: "Fields",
        description:
          "Comma-separated Zoho API field names to return. If empty, the node uses the default fields of the module",
      }),
    record: recordFields.default({}).meta({
      ...on({
        lead: ["create", "update"],
        contact: ["create", "update"],
        account: ["create", "update"],
        deal: ["create", "update"],
      }),
    }),
    searchBy: z
      .enum(["criteria", "email", "phone", "word"])
      .default("criteria")
      .meta({
        ...on({
          lead: ["search"],
          contact: ["search"],
          account: ["search"],
          deal: ["search"],
        }),
        title: "Search By",
        labels: { criteria: "Criteria", email: "Email", phone: "Phone", word: "Word" },
        description: "How to search Zoho CRM records",
      }),
    criteria: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["lead"], operation: ["search"], searchBy: ["criteria"] },
          { resource: ["contact"], operation: ["search"], searchBy: ["criteria"] },
          { resource: ["account"], operation: ["search"], searchBy: ["criteria"] },
          { resource: ["deal"], operation: ["search"], searchBy: ["criteria"] },
        ],
        title: "Criteria",
        description: "Zoho search criteria, for example ((Last_Name:equals:Smith))",
        requiredWhenShown: true,
      }),
    email: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["lead"], operation: ["search"], searchBy: ["email"] },
          { resource: ["contact"], operation: ["search"], searchBy: ["email"] },
          { resource: ["account"], operation: ["search"], searchBy: ["email"] },
          { resource: ["deal"], operation: ["search"], searchBy: ["email"] },
        ],
        title: "Email",
        requiredWhenShown: true,
      }),
    phone: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["lead"], operation: ["search"], searchBy: ["phone"] },
          { resource: ["contact"], operation: ["search"], searchBy: ["phone"] },
          { resource: ["account"], operation: ["search"], searchBy: ["phone"] },
          { resource: ["deal"], operation: ["search"], searchBy: ["phone"] },
        ],
        title: "Phone",
        requiredWhenShown: true,
      }),
    word: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["lead"], operation: ["search"], searchBy: ["word"] },
          { resource: ["contact"], operation: ["search"], searchBy: ["word"] },
          { resource: ["account"], operation: ["search"], searchBy: ["word"] },
          { resource: ["deal"], operation: ["search"], searchBy: ["word"] },
        ],
        title: "Word",
        description: "Search word",
        requiredWhenShown: true,
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        showWhen: [
          { resource: ["lead"], operation: ["getAll", "search"] },
          { resource: ["contact"], operation: ["getAll", "search"] },
          { resource: ["account"], operation: ["getAll", "search"] },
          { resource: ["deal"], operation: ["getAll", "search"] },
        ],
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(100)
      .meta({
        showWhen: [
          { resource: ["lead"], operation: ["getAll", "search"], returnAll: [false] },
          { resource: ["contact"], operation: ["getAll", "search"], returnAll: [false] },
          { resource: ["account"], operation: ["getAll", "search"], returnAll: [false] },
          { resource: ["deal"], operation: ["getAll", "search"], returnAll: [false] },
        ],
        description: "Max number of results to return",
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

export type ZohoCrmConfig = z.output<typeof zohoCrmConfig>;
