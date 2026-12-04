// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["ticket", "user", "organization"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  ticket: ["create", "get", "update", "list", "search"],
  user: ["create", "get", "update", "list", "search"],
  organization: ["create", "get", "update", "list", "search"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const TICKET_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export const TICKET_TYPES = ["problem", "incident", "question", "task"] as const;
export const TICKET_STATUSES = ["new", "open", "pending", "hold", "solved", "closed"] as const;
export const USER_ROLES = ["end-user", "agent", "admin"] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

const customField = z.object({
  id: z.number().int().meta({ title: "ID", description: "Custom field ID" }),
  value: z.unknown().meta({ title: "Value", description: "Custom field value" }),
});

export const zendeskConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("ticket")
      .meta({
        labels: {
          ticket: "Ticket",
          user: "User",
          organization: "Organization",
        },
        hints: {
          ticket: "Create, manage, list, and search tickets",
          user: "Create, manage, list, and search users",
          organization: "Create, manage, list, and search organizations",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          update: "Update",
          list: "List",
          search: "Search",
        },
        hints: {
          create: "Create a record",
          get: "Get a record by ID",
          update: "Update a record by ID",
          list: "List records",
          search: "Search records",
        },
      }),
    id: z
      .number()
      .int()
      .positive()
      .optional()
      .meta({
        ...on(["ticket", "user", "organization"], "get", "update"),
        title: "ID",
        description: "The record ID",
        requiredWhenShown: true,
      }),
    subject: z
      .string()
      .optional()
      .meta({
        ...on("ticket", "create", "update"),
        title: "Subject",
        description: "Ticket subject. Required when creating a ticket",
        requiredWhen: { operation: ["create"] },
      }),
    commentBody: z
      .string()
      .optional()
      .meta({
        ...on("ticket", "create", "update"),
        title: "Comment Body",
        description: "Public comment body. Required when creating a ticket",
        requiredWhen: { operation: ["create"] },
      }),
    priority: z
      .enum(TICKET_PRIORITIES)
      .optional()
      .meta({
        ...on("ticket", "create", "update"),
        title: "Priority",
        description: "Ticket priority",
      }),
    ticketType: z
      .enum(TICKET_TYPES)
      .optional()
      .meta({
        ...on("ticket", "create", "update"),
        title: "Type",
        description: "Ticket type",
      }),
    status: z
      .enum(TICKET_STATUSES)
      .optional()
      .meta({
        ...on("ticket", "create", "update"),
        title: "Status",
        description: "Ticket status",
      }),
    requesterId: z
      .number()
      .int()
      .positive()
      .optional()
      .meta({
        ...on("ticket", "create", "update"),
        title: "Requester ID",
        description: "ID of the user who requested the ticket",
      }),
    assigneeId: z
      .number()
      .int()
      .positive()
      .optional()
      .meta({
        ...on("ticket", "create", "update"),
        title: "Assignee ID",
        description: "ID of the agent assigned to the ticket",
      }),
    tags: z
      .array(z.string())
      .optional()
      .meta({
        ...on("ticket", "create", "update"),
        title: "Tags",
        description: "Tags to apply to the ticket",
      }),
    customFields: z
      .array(customField)
      .optional()
      .meta({
        ...on("ticket", "create", "update"),
        title: "Custom Fields",
        description: "Custom field values as objects with id and value",
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on(["user", "organization"], "create", "update"),
        title: "Name",
        description: "Name. Required when creating a user or organization",
        requiredWhen: { operation: ["create"] },
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...on("user", "create", "update"),
        title: "Email",
        description: "User email address",
      }),
    role: z
      .enum(USER_ROLES)
      .optional()
      .meta({
        ...on("user", "create", "update"),
        title: "Role",
        description: "User role",
      }),
    verified: z
      .boolean()
      .optional()
      .meta({
        ...on("user", "create", "update"),
        title: "Verified",
        description: "Whether the user identity is verified",
      }),
    organizationId: z
      .number()
      .int()
      .positive()
      .optional()
      .meta({
        ...on("user", "create", "update"),
        title: "Organization ID",
        description: "Organization ID for the user",
      }),
    phone: z
      .string()
      .optional()
      .meta({
        ...on("user", "create", "update"),
        title: "Phone",
        description: "User phone number",
      }),
    domainNames: z
      .array(z.string())
      .optional()
      .meta({
        ...on("organization", "create", "update"),
        title: "Domain Names",
        description: "Domain names associated with the organization",
      }),
    details: z
      .string()
      .optional()
      .meta({
        ...on("organization", "create", "update"),
        title: "Details",
        description: "Details about the organization",
      }),
    notes: z
      .string()
      .optional()
      .meta({
        ...on("organization", "create", "update"),
        title: "Notes",
        description: "Notes about the organization",
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on(["ticket", "user", "organization"], "search"),
        title: "Query",
        description: "Search query",
        requiredWhenShown: true,
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...on(["ticket", "user", "organization"], "list", "search"),
        title: "Return All",
        description: "Return all matching records instead of only the first page or limit",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(1000)
      .default(100)
      .meta({
        ...on(["ticket", "user", "organization"], "list", "search"),
        title: "Limit",
        description: "Maximum number of records to return when Return All is false",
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

    const need = (value: unknown, path: string, message: string) => {
      if (value === undefined || value === null) {
        context.addIssue({ code: "custom", path: [path], message });
        return;
      }
      if (typeof value === "string" && value.trim() === "") {
        context.addIssue({ code: "custom", path: [path], message });
      }
    };

    if (config.operation === "get" || config.operation === "update") {
      need(config.id, "id", `${config.resource} ${config.operation} needs an ID`);
    }

    if (config.operation === "search") {
      need(config.query, "query", `${config.resource} search needs a query`);
    }

    if (config.resource === "ticket" && config.operation === "create") {
      need(config.subject, "subject", "Ticket create needs a subject");
      need(config.commentBody, "commentBody", "Ticket create needs a comment body");
    }

    if (config.resource === "user" && config.operation === "create") {
      need(config.name, "name", "User create needs a name");
    }

    if (config.resource === "organization" && config.operation === "create") {
      need(config.name, "name", "Organization create needs a name");
    }
  });

export type ZendeskConfig = z.output<typeof zendeskConfig>;
