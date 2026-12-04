// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["account", "contact", "lead", "opportunity", "sobject", "query"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  account: ["create", "get", "update", "delete", "getMany"],
  contact: ["create", "get", "update", "delete", "getMany"],
  lead: ["create", "get", "update", "delete", "getMany"],
  opportunity: ["create", "get", "update", "delete", "getMany"],
  sobject: ["create", "get", "update", "delete"],
  query: ["execute"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const STANDARD_OBJECTS = ["account", "contact", "lead", "opportunity"] as const;
const RECORD_OBJECTS = [...STANDARD_OBJECTS, "sobject"] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | readonly Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const salesforceConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("account")
      .meta({
        labels: {
          account: "Account",
          contact: "Contact",
          lead: "Lead",
          opportunity: "Opportunity",
          sobject: "SObject",
          query: "Query",
        },
        hints: {
          account: "Work with Account records",
          contact: "Work with Contact records",
          lead: "Work with Lead records",
          opportunity: "Work with Opportunity records",
          sobject: "Work with any Salesforce object by API name",
          query: "Run a SOQL query",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getMany")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          update: "Update",
          delete: "Delete",
          getMany: "Get Many",
          execute: "Execute",
        },
        hints: {
          create: "Create a record",
          get: "Get a record by ID",
          update: "Update a record by ID",
          delete: "Delete a record by ID",
          getMany: "Get many records using SOQL",
          execute: "Execute a SOQL query",
        },
      }),
    sObjectName: z
      .string()
      .optional()
      .meta({
        ...on("sobject", "create", "get", "update", "delete"),
        title: "SObject Name",
        description: "The Salesforce API name of the object, for example Account or MyObject__c",
        requiredWhenShown: true,
      }),
    recordId: z
      .string()
      .optional()
      .meta({
        ...on(RECORD_OBJECTS, "get", "update", "delete"),
        title: "Record ID",
        description: "The Salesforce record ID",
        requiredWhenShown: true,
      }),
    fields: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ui: "fields",
        ...on(RECORD_OBJECTS, "create", "update"),
        title: "Fields",
        description: "Field names and values to send to Salesforce",
      }),
    soql: z
      .string()
      .optional()
      .meta({
        ...on([...STANDARD_OBJECTS, "query"], "getMany", "execute"),
        title: "SOQL",
        description:
          "The SOQL query to run. For Get Many on standard objects, leave empty to use a default query",
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...on([...STANDARD_OBJECTS, "query"], "getMany", "execute"),
        title: "Return All",
        description: "Follow nextRecordsUrl until all records are returned",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(10_000)
      .default(200)
      .meta({
        showWhen: [
          { resource: ["account"], operation: ["getMany"], returnAll: [false] },
          { resource: ["contact"], operation: ["getMany"], returnAll: [false] },
          { resource: ["lead"], operation: ["getMany"], returnAll: [false] },
          { resource: ["opportunity"], operation: ["getMany"], returnAll: [false] },
          { resource: ["query"], operation: ["execute"], returnAll: [false] },
        ],
        title: "Limit",
        description: "Maximum number of records to return",
      }),
    apiVersion: z.string().default("60.0").meta({
      title: "API Version",
      description: "Salesforce REST API version, for example 60.0",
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

    const isRecordObject = (RECORD_OBJECTS as readonly string[]).includes(config.resource);
    const op = config.operation;

    if (config.resource === "sobject" && !config.sObjectName?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["sObjectName"],
        message: "SObject operations need an SObject name",
      });
    }

    if (isRecordObject && ["get", "update", "delete"].includes(op) && !config.recordId?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["recordId"],
        message: `${config.resource} ${op} needs a record ID`,
      });
    }

    if (isRecordObject && ["create", "update"].includes(op)) {
      if (!config.fields || Object.keys(config.fields).length === 0) {
        context.addIssue({
          code: "custom",
          path: ["fields"],
          message: `${config.resource} ${op} needs at least one field`,
        });
      }
    }

    if (config.resource === "query" && op === "execute" && !config.soql?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["soql"],
        message: "Query execute needs a SOQL query",
      });
    }
  });

export type SalesforceConfig = z.output<typeof salesforceConfig>;
