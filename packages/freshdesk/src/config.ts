// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["ticket", "contact", "company"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  ticket: ["create", "get", "list", "update"],
  contact: ["create", "get", "list", "update"],
  company: ["create", "get", "list", "update"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const TICKET_STATUSES = [2, 3, 4, 5] as const;
export const TICKET_PRIORITIES = [1, 2, 3, 4] as const;
export const TICKET_SOURCES = [1, 2, 3, 7, 9, 10] as const;

const TICKET_STATUS_LABELS: Record<string, string> = {
  "2": "Open",
  "3": "Pending",
  "4": "Resolved",
  "5": "Closed",
};
const TICKET_PRIORITY_LABELS: Record<string, string> = {
  "1": "Low",
  "2": "Medium",
  "3": "High",
  "4": "Urgent",
};
const TICKET_SOURCE_LABELS: Record<string, string> = {
  "1": "Email",
  "2": "Portal",
  "3": "Phone",
  "7": "Chat",
  "9": "Feedback Widget",
  "10": "Outbound Email",
};

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

const _onList = (resource: Resource) => ({
  showWhen: { resource: [resource], operation: ["list"] },
});

const idField = (title: string, description: string, operations: Operations) =>
  z
    .number()
    .int()
    .positive()
    .optional()
    .meta({
      ...on(operations),
      title,
      description,
      requiredWhenShown: true,
    });

const ticketStatus = z
  .union([z.literal(2), z.literal(3), z.literal(4), z.literal(5)])
  .meta({ labels: TICKET_STATUS_LABELS });
const ticketPriority = z
  .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
  .meta({ labels: TICKET_PRIORITY_LABELS });
const ticketSource = z
  .union([z.literal(1), z.literal(2), z.literal(3), z.literal(7), z.literal(9), z.literal(10)])
  .meta({ labels: TICKET_SOURCE_LABELS });

const customFields = z.record(z.string(), z.unknown()).meta({
  ui: "fields",
  title: "Custom Fields",
  description: "Custom field keys and values for the Freshdesk record",
});

export const freshdeskConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("ticket")
      .meta({
        labels: {
          ticket: "Ticket",
          contact: "Contact",
          company: "Company",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          list: "List",
          update: "Update",
        },
        hints: {
          create: "Create a record",
          get: "Get a record by ID",
          list: "List records",
          update: "Update a record by ID",
        },
      }),

    // Ticket
    ticketId: idField("Ticket ID", "The ID of the ticket", {
      ticket: ["get", "update"],
    }),
    subject: z
      .string()
      .optional()
      .meta({
        ...on({ ticket: ["create", "update"] }),
        title: "Subject",
        description: "Subject of the ticket",
        requiredWhen: { resource: ["ticket"], operation: ["create"] },
      }),
    description: z
      .string()
      .optional()
      .meta({
        ...on({ ticket: ["create", "update"] }),
        title: "Description",
        description: "HTML content of the ticket",
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...on({ ticket: ["create", "update"], contact: ["create", "update"] }),
        title: "Email",
        description: "Email address of the ticket requester or the contact",
      }),
    requesterId: z
      .number()
      .int()
      .positive()
      .optional()
      .meta({
        ...on({ ticket: ["create", "update"] }),
        title: "Requester ID",
        description:
          "ID of the requester contact. For ticket create, provide email or requester ID",
      }),
    status: ticketStatus.optional().meta({
      ...on({ ticket: ["create", "update"] }),
      title: "Status",
      description: "Ticket status",
    }),
    priority: ticketPriority.optional().meta({
      ...on({ ticket: ["create", "update"] }),
      title: "Priority",
      description: "Ticket priority",
    }),
    source: ticketSource.optional().meta({
      ...on({ ticket: ["create", "update"] }),
      title: "Source",
      description: "Ticket source channel",
    }),
    companyIdForTicket: z
      .number()
      .int()
      .positive()
      .optional()
      .meta({
        ...on({ ticket: ["create", "update"] }),
        title: "Company ID",
        description: "Company associated with the ticket",
      }),
    ticketCustomFields: customFields.default({}).meta({
      ...on({ ticket: ["create", "update"] }),
      title: "Ticket Custom Fields",
    }),
    includeDescription: z
      .boolean()
      .default(false)
      .meta({
        showWhen: { resource: ["ticket"], operation: ["list"] },
        title: "Include Description",
        description: "Include the ticket description in list results",
      }),

    // Contact
    contactId: idField("Contact ID", "The ID of the contact", {
      contact: ["get", "update"],
    }),
    name: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["contact"], operation: ["create"] },
          { resource: ["company"], operation: ["create", "update"] },
          { resource: ["contact"], operation: ["update"] },
        ],
        title: "Name",
        description: "Name of the contact or company",
      }),
    phone: z
      .string()
      .optional()
      .meta({
        ...on({ contact: ["create", "update"] }),
        title: "Phone",
        description: "Phone number",
      }),
    mobile: z
      .string()
      .optional()
      .meta({
        ...on({ contact: ["create", "update"] }),
        title: "Mobile",
        description: "Mobile number",
      }),
    jobTitle: z
      .string()
      .optional()
      .meta({
        ...on({ contact: ["create", "update"] }),
        title: "Job Title",
        description: "Job title of the contact",
      }),
    contactCompanyId: z
      .number()
      .int()
      .positive()
      .optional()
      .meta({
        ...on({ contact: ["create", "update"] }),
        title: "Company ID",
        description: "Primary company ID for the contact",
      }),
    contactCustomFields: customFields.default({}).meta({
      ...on({ contact: ["create", "update"] }),
      title: "Contact Custom Fields",
    }),

    // Company
    companyId: idField("Company ID", "The ID of the company", {
      company: ["get", "update"],
    }),
    domains: z
      .array(z.string().min(1))
      .optional()
      .meta({
        ...on({ company: ["create", "update"] }),
        title: "Domains",
        description: "Domains associated with the company",
      }),
    companyDescription: z
      .string()
      .optional()
      .meta({
        ...on({ company: ["create", "update"] }),
        title: "Description",
        description: "Description of the company",
      }),
    note: z
      .string()
      .optional()
      .meta({
        ...on({ company: ["create", "update"] }),
        title: "Note",
        description: "Note about the company",
      }),
    companyCustomFields: customFields.default({}).meta({
      ...on({ company: ["create", "update"] }),
      title: "Company Custom Fields",
    }),

    // List options
    page: z
      .number()
      .int()
      .min(1)
      .default(1)
      .meta({
        showWhen: [
          { resource: ["ticket"], operation: ["list"] },
          { resource: ["contact"], operation: ["list"] },
          { resource: ["company"], operation: ["list"] },
        ],
        title: "Page",
        description: "Page number to fetch (1-based)",
      }),
    perPage: z
      .number()
      .int()
      .min(1)
      .max(100)
      .default(30)
      .meta({
        showWhen: [
          { resource: ["ticket"], operation: ["list"] },
          { resource: ["contact"], operation: ["list"] },
          { resource: ["company"], operation: ["list"] },
        ],
        title: "Per Page",
        description: "Number of records per page (max 100)",
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        showWhen: [
          { resource: ["ticket"], operation: ["list"] },
          { resource: ["contact"], operation: ["list"] },
          { resource: ["company"], operation: ["list"] },
        ],
        title: "Return All",
        description: "Fetch all pages. For tickets, Freshdesk caps results at 300 pages",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(30_000)
      .default(100)
      .meta({
        showWhen: [
          { resource: ["ticket"], operation: ["list"], returnAll: [false] },
          { resource: ["contact"], operation: ["list"], returnAll: [false] },
          { resource: ["company"], operation: ["list"], returnAll: [false] },
        ],
        title: "Limit",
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
    if (config.resource === "ticket" && config.operation === "create") {
      if (!config.subject?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["subject"],
          message: "Subject is required to create a ticket",
        });
      }
      if (!config.email?.trim() && config.requesterId === undefined) {
        context.addIssue({
          code: "custom",
          path: ["email"],
          message: "Provide email or requester ID to create a ticket",
        });
      }
    }
    if (config.resource === "contact" && config.operation === "create") {
      if (!config.name?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["name"],
          message: "Name is required to create a contact",
        });
      }
    }
    if (config.resource === "company" && config.operation === "create") {
      if (!config.name?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["name"],
          message: "Name is required to create a company",
        });
      }
    }
  });

export type FreshdeskConfig = z.output<typeof freshdeskConfig>;
