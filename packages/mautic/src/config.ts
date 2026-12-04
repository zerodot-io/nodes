// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["contact", "company", "campaign", "email", "segment"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  contact: ["get", "getMany", "create", "update", "delete"],
  company: ["get", "getMany", "create", "update", "delete", "addContact", "removeContact"],
  campaign: ["get", "getMany", "addContact", "removeContact"],
  email: ["get", "getMany", "sendToContact", "sendToSegment"],
  segment: ["get", "getMany", "addContact", "removeContact"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const ORDER_DIRS = ["asc", "desc"] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

const hasText = (value: string | undefined): boolean =>
  typeof value === "string" && value.trim() !== "";

export const mauticConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("contact")
      .meta({
        labels: {
          contact: "Contact",
          company: "Company",
          campaign: "Campaign",
          email: "Email",
          segment: "Segment",
        },
        hints: {
          contact: "Manage contacts in Mautic",
          company: "Manage companies in Mautic",
          campaign: "Manage campaigns and campaign membership",
          email: "Manage emails and send them",
          segment: "Manage segments and segment membership",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getMany")
      .meta({
        labels: {
          get: "Get",
          getMany: "Get Many",
          create: "Create",
          update: "Update",
          delete: "Delete",
          addContact: "Add Contact",
          removeContact: "Remove Contact",
          sendToContact: "Send to Contact",
          sendToSegment: "Send to Segment",
        },
        hints: {
          get: "Get one record by ID",
          getMany: "List records",
          create: "Create a record",
          update: "Update a record",
          delete: "Delete a record",
          addContact: "Add a contact to the record",
          removeContact: "Remove a contact from the record",
          sendToContact: "Send an email to a contact",
          sendToSegment: "Send a segment email",
        },
      }),
    id: z
      .string()
      .optional()
      .meta({
        ...on(["contact", "company", "campaign", "email", "segment"], "get", "update", "delete"),
        title: "ID",
        description: "The record ID",
        requiredWhenShown: true,
      }),
    contactId: z
      .string()
      .optional()
      .meta({
        ...on(["company", "campaign", "segment"], "addContact", "removeContact"),
        ...on("email", "sendToContact"),
        showWhen: {
          resource: ["company", "campaign", "segment", "email"],
          operation: ["addContact", "removeContact", "sendToContact"],
        },
        title: "Contact ID",
        description: "The contact ID",
        requiredWhenShown: true,
      }),
    companyId: z
      .string()
      .optional()
      .meta({
        ...on("company", "addContact", "removeContact"),
        title: "Company ID",
        description: "The company ID",
        requiredWhenShown: true,
      }),
    campaignId: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "addContact", "removeContact"),
        title: "Campaign ID",
        description: "The campaign ID",
        requiredWhenShown: true,
      }),
    segmentId: z
      .string()
      .optional()
      .meta({
        ...on("segment", "addContact", "removeContact"),
        title: "Segment ID",
        description: "The segment ID",
        requiredWhenShown: true,
      }),
    emailId: z
      .string()
      .optional()
      .meta({
        ...on("email", "sendToContact", "sendToSegment"),
        title: "Email ID",
        description: "The email ID",
        requiredWhenShown: true,
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...on(["contact", "company", "campaign", "email", "segment"], "getMany"),
        title: "Return All",
        description: "Return all results by paginating through the API",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(200)
      .default(30)
      .meta({
        ...on(["contact", "company", "campaign", "email", "segment"], "getMany"),
        title: "Limit",
        description: "Maximum number of results to return when Return All is off",
      }),
    search: z
      .string()
      .optional()
      .meta({
        ...on(["contact", "company", "campaign", "email", "segment"], "getMany"),
        title: "Search",
        description: "Search string to filter results",
      }),
    orderBy: z
      .string()
      .optional()
      .meta({
        ...on(["contact", "company", "campaign", "email", "segment"], "getMany"),
        title: "Order By",
        description: "Field to order results by",
      }),
    orderByDir: z
      .enum(ORDER_DIRS)
      .optional()
      .meta({
        ...on(["contact", "company", "campaign", "email", "segment"], "getMany"),
        title: "Order Direction",
        description: "Sort direction",
        labels: { asc: "Ascending", desc: "Descending" },
      }),
    fields: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...on(["contact", "company"], "create", "update"),
        title: "Fields",
        description:
          "Field aliases and values to send. For companies, include companyname when creating",
      }),
    tokens: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...on("email", "sendToContact"),
        title: "Tokens",
        description: "Optional token replacements for the email",
      }),
    listIds: z
      .array(z.union([z.string(), z.number()]))
      .optional()
      .meta({
        ...on("email", "sendToSegment"),
        title: "List IDs",
        description: "Optional segment/list IDs to send to. Leave empty to send to linked segments",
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

    const op = `${config.resource}.${config.operation}`;
    const need = (value: string | undefined, path: string, label: string) => {
      if (!hasText(value)) {
        context.addIssue({
          code: "custom",
          path: [path],
          message: `Mautic ${op} needs "${label}"`,
        });
      }
    };

    if (["get", "update", "delete"].includes(config.operation)) {
      need(config.id, "id", "id");
    }

    if (config.operation === "addContact" || config.operation === "removeContact") {
      need(config.contactId, "contactId", "contactId");
      if (config.resource === "company") need(config.companyId, "companyId", "companyId");
      if (config.resource === "campaign") need(config.campaignId, "campaignId", "campaignId");
      if (config.resource === "segment") need(config.segmentId, "segmentId", "segmentId");
    }

    if (config.resource === "email" && config.operation === "sendToContact") {
      need(config.emailId, "emailId", "emailId");
      need(config.contactId, "contactId", "contactId");
    }
    if (config.resource === "email" && config.operation === "sendToSegment") {
      need(config.emailId, "emailId", "emailId");
    }

    if (config.resource === "company" && config.operation === "create") {
      const fields = config.fields;
      const name = fields?.companyname;
      if (typeof name !== "string" || name.trim() === "") {
        context.addIssue({
          code: "custom",
          path: ["fields", "companyname"],
          message: 'Mautic company.create needs "companyname" in fields',
        });
      }
    }
  });

export type MauticConfig = z.output<typeof mauticConfig>;
