// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["mail", "contact", "list", "template", "stat"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  mail: ["send"],
  contact: ["upsert", "search", "getByEmails", "delete"],
  list: ["getAll", "create", "delete"],
  template: ["getAll", "get", "create"],
  stat: ["getGlobal"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const TEMPLATE_GENERATIONS = ["legacy", "dynamic"] as const;
const STAT_AGGREGATIONS = ["day", "week", "month"] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const sendgridConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("mail")
      .meta({
        labels: {
          mail: "Mail",
          contact: "Contact",
          list: "List",
          template: "Template",
          stat: "Stat",
        },
        hints: {
          mail: "Send transactional or template emails",
          contact: "Create, search, and delete marketing contacts",
          list: "Manage marketing contact lists",
          template: "Manage transactional templates",
          stat: "Read global email statistics",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("send")
      .meta({
        labels: {
          send: "Send",
          upsert: "Upsert",
          search: "Search",
          getByEmails: "Get by Emails",
          delete: "Delete",
          getAll: "Get Many",
          create: "Create",
          get: "Get",
          getGlobal: "Get Global",
        },
        hints: {
          send: "Send an email through SendGrid Mail Send",
          upsert: "Add or update contacts",
          search: "Search contacts with SGQL",
          getByEmails: "Look up contacts by email address",
          delete: "Delete contacts by ID or all contacts",
          getAll: "List resources",
          create: "Create a resource",
          get: "Get a resource by ID",
          getGlobal: "Get global email stats by date range",
        },
      }),
    // mail.send
    fromEmail: z
      .string()
      .optional()
      .meta({
        ...on("mail", "send"),
        title: "From Email",
        description: "Sender email address",
        requiredWhenShown: true,
      }),
    fromName: z
      .string()
      .optional()
      .meta({
        ...on("mail", "send"),
        title: "From Name",
        description: "Sender display name",
      }),
    to: z
      .string()
      .optional()
      .meta({
        ...on("mail", "send"),
        title: "To",
        description: "Recipient email addresses, separated by commas or new lines",
        requiredWhenShown: true,
      }),
    subject: z
      .string()
      .optional()
      .meta({
        ...on("mail", "send"),
        title: "Subject",
        description: "Email subject. Can be omitted when a dynamic template provides it",
      }),
    text: z
      .string()
      .optional()
      .meta({
        ...on("mail", "send"),
        title: "Text",
        description: "Plain text content",
      }),
    html: z
      .string()
      .optional()
      .meta({
        ...on("mail", "send"),
        title: "HTML",
        description: "HTML content",
      }),
    templateId: z
      .string()
      .optional()
      .meta({
        ...on(["mail", "template"], "send", "get"),
        title: "Template ID",
        description:
          "SendGrid template ID. Required for template get; optional for mail send when using text or HTML",
      }),
    dynamicTemplateData: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...on("mail", "send"),
        title: "Dynamic Template Data",
        description: "JSON object passed to a dynamic template",
      }),
    replyToEmail: z
      .string()
      .optional()
      .meta({
        ...on("mail", "send"),
        title: "Reply-To Email",
        description: "Reply-to email address",
      }),
    categories: z
      .array(z.string())
      .optional()
      .meta({
        ...on("mail", "send"),
        title: "Categories",
        description: "Categories to attach to the message for stats grouping",
      }),
    sandboxMode: z
      .boolean()
      .default(false)
      .meta({
        ...on("mail", "send"),
        title: "Sandbox Mode",
        description: "Validate the request without sending the email",
      }),
    // contact.upsert
    contacts: z
      .array(z.record(z.string(), z.unknown()))
      .optional()
      .meta({
        ...on("contact", "upsert"),
        title: "Contacts",
        description:
          "Contact objects to add or update. Each contact should include at least an email",
        requiredWhenShown: true,
      }),
    listIds: z
      .array(z.string())
      .optional()
      .meta({
        ...on("contact", "upsert"),
        title: "List IDs",
        description: "Marketing list IDs to add the contacts to",
      }),
    // contact.search
    query: z
      .string()
      .optional()
      .meta({
        ...on("contact", "search"),
        title: "Query",
        description: 'SGQL query, for example email LIKE "%@example.com%"',
        requiredWhenShown: true,
      }),
    // contact.getByEmails
    emails: z
      .string()
      .optional()
      .meta({
        ...on("contact", "getByEmails"),
        title: "Emails",
        description: "Email addresses to look up, separated by commas or new lines",
        requiredWhenShown: true,
      }),
    // contact.delete
    ids: z
      .string()
      .optional()
      .meta({
        ...on("contact", "delete"),
        title: "Contact IDs",
        description: "Contact IDs to delete, separated by commas or new lines",
      }),
    deleteAllContacts: z
      .boolean()
      .default(false)
      .meta({
        ...on("contact", "delete"),
        title: "Delete All Contacts",
        description: "Delete all contacts. Use with care",
      }),
    // list/template pagination
    pageSize: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .meta({
        ...on(["list", "template"], "getAll"),
        title: "Page Size",
        description: "Number of results to return",
      }),
    pageToken: z
      .string()
      .optional()
      .meta({
        ...on(["list", "template"], "getAll"),
        title: "Page Token",
        description: "Pagination token from a previous response",
      }),
    // list.create / template.create
    name: z
      .string()
      .optional()
      .meta({
        ...on(["list", "template"], "create"),
        title: "Name",
        description: "Name of the resource",
        requiredWhenShown: true,
      }),
    // list.delete
    listId: z
      .string()
      .optional()
      .meta({
        ...on("list", "delete"),
        title: "List ID",
        description: "Marketing list ID",
        requiredWhenShown: true,
      }),
    deleteContacts: z
      .boolean()
      .default(false)
      .meta({
        ...on("list", "delete"),
        title: "Delete Contacts",
        description: "Also delete contacts on the list that are not on other lists",
      }),
    // template.getAll/create
    generations: z
      .enum(TEMPLATE_GENERATIONS)
      .optional()
      .meta({
        ...on("template", "getAll", "create"),
        title: "Generation",
        description: "Template generation",
        labels: {
          legacy: "Legacy",
          dynamic: "Dynamic",
        },
      }),
    // stat.getGlobal
    startDate: z
      .string()
      .optional()
      .meta({
        ...on("stat", "getGlobal"),
        title: "Start Date",
        description: "Start date in YYYY-MM-DD format",
        requiredWhenShown: true,
      }),
    endDate: z
      .string()
      .optional()
      .meta({
        ...on("stat", "getGlobal"),
        title: "End Date",
        description: "End date in YYYY-MM-DD format",
      }),
    aggregatedBy: z
      .enum(STAT_AGGREGATIONS)
      .optional()
      .meta({
        ...on("stat", "getGlobal"),
        title: "Aggregated By",
        description: "How to group stats",
        labels: {
          day: "Day",
          week: "Week",
          month: "Month",
        },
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
    const need = (value: string | undefined, path: string, message: string) => {
      if (!value?.trim()) {
        context.addIssue({ code: "custom", path: [path], message });
      }
    };

    if (op === "mail.send") {
      need(config.fromEmail, "fromEmail", "Mail send needs a from email");
      need(config.to, "to", "Mail send needs at least one recipient");
      const hasTemplate = Boolean(config.templateId?.trim());
      const hasContent = Boolean(config.text?.trim() || config.html?.trim());
      if (!hasTemplate && !hasContent) {
        context.addIssue({
          code: "custom",
          path: ["text"],
          message: "Mail send needs text, html, or a template ID",
        });
      }
      if (!hasTemplate && !config.subject?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["subject"],
          message: "Mail send needs a subject unless a template provides it",
        });
      }
    }

    if (op === "contact.upsert") {
      if (!config.contacts?.length) {
        context.addIssue({
          code: "custom",
          path: ["contacts"],
          message: "Contact upsert needs at least one contact",
        });
      }
    }
    if (op === "contact.search") need(config.query, "query", "Contact search needs a query");
    if (op === "contact.getByEmails") {
      need(config.emails, "emails", "Contact get by emails needs at least one email");
    }
    if (op === "contact.delete") {
      if (!config.deleteAllContacts && !config.ids?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["ids"],
          message: "Contact delete needs contact IDs or delete all contacts",
        });
      }
    }
    if (op === "list.create") need(config.name, "name", "List create needs a name");
    if (op === "list.delete") need(config.listId, "listId", "List delete needs a list ID");
    if (op === "template.get")
      need(config.templateId, "templateId", "Template get needs a template ID");
    if (op === "template.create") {
      need(config.name, "name", "Template create needs a name");
      if (!config.generations) {
        context.addIssue({
          code: "custom",
          path: ["generations"],
          message: "Template create needs a generation",
        });
      }
    }
    if (op === "stat.getGlobal")
      need(config.startDate, "startDate", "Global stats need a start date");
  });

export type SendGridConfig = z.output<typeof sendgridConfig>;
