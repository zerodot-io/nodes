// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["contact", "conversation", "note"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  contact: ["create", "get", "update", "list", "search"],
  conversation: ["create", "get", "list", "search", "reply"],
  note: ["create", "list"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const intercomConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("contact")
      .meta({
        labels: {
          contact: "Contact",
          conversation: "Conversation",
          note: "Note",
        },
        hints: {
          contact: "Create, get, update, list, or search contacts",
          conversation: "Create, get, list, search, or reply to conversations",
          note: "Create or list notes on a contact",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          update: "Update",
          list: "List",
          search: "Search",
          reply: "Reply",
        },
        hints: {
          create: "Create a new record",
          get: "Get a record by ID",
          update: "Update a record by ID",
          list: "List records",
          search: "Search records with a query",
          reply: "Reply to a conversation",
        },
      }),
    id: z
      .string()
      .optional()
      .meta({
        ...on(["contact", "conversation"], "get", "update", "reply"),
        title: "ID",
        description: "The record ID",
        requiredWhenShown: true,
      }),
    contactId: z
      .string()
      .optional()
      .meta({
        ...on("note", "create", "list"),
        title: "Contact ID",
        description: "The contact ID the note belongs to",
        requiredWhenShown: true,
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...on("contact", "create", "update"),
        title: "Email",
        description: "The contact email address",
      }),
    externalId: z
      .string()
      .optional()
      .meta({
        ...on("contact", "create", "update"),
        title: "External ID",
        description: "Your external identifier for the contact",
      }),
    phone: z
      .string()
      .optional()
      .meta({
        ...on("contact", "create", "update"),
        title: "Phone",
        description: "The contact phone number",
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on("contact", "create", "update"),
        title: "Name",
        description: "The contact name",
      }),
    role: z
      .enum(["user", "lead"])
      .optional()
      .meta({
        ...on("contact", "create", "update"),
        title: "Role",
        description: "The contact role",
        labels: { user: "User", lead: "Lead" },
      }),
    customAttributes: z
      .string()
      .optional()
      .meta({
        ...on("contact", "create", "update"),
        title: "Custom Attributes (JSON)",
        description: "A JSON object of custom attributes",
      }),
    body: z
      .string()
      .optional()
      .meta({
        ...on(["conversation", "note"], "create", "reply"),
        title: "Body",
        description: "The message or note body",
        requiredWhenShown: true,
      }),
    fromType: z
      .enum(["user", "lead", "contact"])
      .optional()
      .meta({
        ...on("conversation", "create"),
        title: "From Type",
        description: "The type of the conversation author",
        labels: { user: "User", lead: "Lead", contact: "Contact" },
      }),
    fromId: z
      .string()
      .optional()
      .meta({
        ...on("conversation", "create"),
        title: "From ID",
        description: "The Intercom ID of the conversation author",
      }),
    messageType: z
      .enum(["comment", "note", "quick_reply"])
      .optional()
      .meta({
        ...on("conversation", "reply"),
        title: "Message Type",
        description: "The reply type",
        labels: { comment: "Comment", note: "Note", quick_reply: "Quick Reply" },
      }),
    adminId: z
      .string()
      .optional()
      .meta({
        ...on(["conversation", "note"], "reply", "create"),
        title: "Admin ID",
        description: "The admin ID sending the message or creating the note",
      }),
    intercomUserId: z
      .string()
      .optional()
      .meta({
        ...on("conversation", "reply"),
        title: "Intercom User ID",
        description: "The Intercom user or contact ID sending the reply",
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on(["contact", "conversation"], "search"),
        title: "Query (JSON)",
        description:
          'A JSON search query object, for example {"field":"email","operator":"=","value":"a@b.com"}',
        requiredWhenShown: true,
      }),
    perPage: z
      .number()
      .int()
      .min(1)
      .max(150)
      .optional()
      .meta({
        ...on(["contact", "conversation", "note"], "list", "search"),
        title: "Per Page",
        description: "Number of results per page",
      }),
    startingAfter: z
      .string()
      .optional()
      .meta({
        ...on(["contact", "conversation", "note"], "list", "search"),
        title: "Starting After",
        description: "Cursor from a previous response pages.next.starting_after",
      }),
    payload: z
      .string()
      .optional()
      .meta({
        ...on(["contact", "conversation", "note"], "create", "update", "reply", "search"),
        title: "Payload (JSON)",
        description: "Optional JSON object merged into the request body for advanced fields",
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

    const op = `${config.resource}.${config.operation}`;
    const need = (value: string | undefined, path: string, label: string) => {
      if (!value?.trim()) {
        context.addIssue({ code: "custom", path: [path], message: `${op} needs ${label}` });
      }
    };

    if (
      (config.resource === "contact" && ["get", "update"].includes(config.operation)) ||
      (config.resource === "conversation" && ["get", "reply"].includes(config.operation))
    ) {
      need(config.id, "id", "an ID");
    }
    if (config.resource === "note" && ["create", "list"].includes(config.operation)) {
      need(config.contactId, "contactId", "a contact ID");
    }
    if (config.resource === "note" && config.operation === "create") {
      need(config.body, "body", "a body");
    }
    if (config.resource === "conversation" && config.operation === "create") {
      need(config.body, "body", "a body");
      need(config.fromType, "fromType", "a from type");
      need(config.fromId, "fromId", "a from ID");
    }
    if (config.resource === "conversation" && config.operation === "reply") {
      need(config.body, "body", "a body");
      need(config.messageType, "messageType", "a message type");
      if (!config.adminId?.trim() && !config.intercomUserId?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["adminId"],
          message: `${op} needs an admin ID or Intercom user ID`,
        });
      }
    }
    if (
      (config.resource === "contact" || config.resource === "conversation") &&
      config.operation === "search"
    ) {
      need(config.query, "query", "a query");
    }
  });

export type IntercomConfig = z.output<typeof intercomConfig>;
