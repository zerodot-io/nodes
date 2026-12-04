// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["contact", "transactionalEmail"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  contact: ["create", "get", "getMany", "update", "delete"],
  transactionalEmail: ["send"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const IDENTIFIER_TYPES = ["email_id", "ext_id", "contact_id"] as const;

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

const isList = on({ contact: ["getMany"] });

const recipient = z.object({
  email: z.string().min(1).meta({ placeholder: "ada@example.com" }),
  name: z.string().optional().meta({ placeholder: "Ada" }),
});

export const brevoConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("contact")
      .meta({
        labels: {
          contact: "Contact",
          transactionalEmail: "Transactional Email",
        },
        hints: {
          contact: "Create, get, update, or delete a contact",
          transactionalEmail: "Send a transactional email",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          getMany: "Get Many",
          update: "Update",
          delete: "Delete",
          send: "Send",
        },
        hints: {
          create: "Create a new item",
          get: "Get one item by its identifier",
          getMany: "Get many items",
          update: "Change an item",
          delete: "Delete an item. This cannot be undone",
          send: "Send a transactional email",
        },
      }),

    // contact
    identifier: z
      .string()
      .optional()
      .meta({
        ...on({ contact: ["get", "update", "delete"] }),
        description:
          "The contact identifier. It can be an email address, a contact ID, or an external ID",
        requiredWhenShown: true,
      }),
    identifierType: z
      .enum(IDENTIFIER_TYPES)
      .default("email_id")
      .meta({
        ...on({ contact: ["get", "update", "delete"] }),
        title: "Identifier Type",
        labels: {
          email_id: "Email",
          ext_id: "External ID",
          contact_id: "Contact ID",
        },
        hints: {
          email_id: "The identifier is an email address",
          ext_id: "The identifier is the external ID (ext_id)",
          contact_id: "The identifier is the numeric contact ID",
        },
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...on({ contact: ["create"] }),
        description: "The email address of the contact",
        requiredWhenShown: true,
      }),
    attributes: z
      .record(z.string(), z.unknown())
      .default({})
      .meta({
        ...on({ contact: ["create", "update"] }),
        ui: "fields",
        description: "Contact attributes, such as FIRSTNAME or LASTNAME",
      }),
    listIds: z
      .array(z.number().int())
      .default([])
      .meta({
        ...on({ contact: ["create", "update"] }),
        title: "List IDs",
        description: "IDs of the lists to add the contact to",
      }),
    unlinkListIds: z
      .array(z.number().int())
      .default([])
      .meta({
        ...on({ contact: ["update"] }),
        title: "Unlink List IDs",
        description: "IDs of the lists to remove the contact from",
      }),
    updateEnabled: z
      .boolean()
      .default(false)
      .meta({
        ...on({ contact: ["create"] }),
        description: "Update the contact if it already exists",
      }),
    extId: z
      .string()
      .optional()
      .meta({
        ...on({ contact: ["create"] }),
        title: "External ID",
        description: "An external identifier for the contact",
      }),
    emailBlacklisted: z
      .boolean()
      .optional()
      .meta({
        ...on({ contact: ["update"] }),
        description: "Block or unblock the contact from transactional emails",
      }),
    smsBlacklisted: z
      .boolean()
      .optional()
      .meta({
        ...on({ contact: ["update"] }),
        description: "Block or unblock the contact from SMS",
      }),
    filters: z
      .object({
        sort: z.enum(["asc", "desc"]).meta({
          labels: { asc: "Oldest First", desc: "Newest First" },
          hints: {
            asc: "Sort by creation date ascending",
            desc: "Sort by creation date descending",
          },
        }),
        modifiedSince: z.string().meta({
          description: "Only contacts modified after this date (YYYY-MM-DDTHH:mm:ss.SSSZ)",
        }),
        createdSince: z.string().meta({
          description: "Only contacts created after this date (YYYY-MM-DDTHH:mm:ss.SSSZ)",
        }),
        filter: z.string().meta({
          description: 'Filter contacts, for example filter=equals(FIRSTNAME,"Ada")',
        }),
      })
      .partial()
      .default({})
      .meta(on({ contact: ["getMany"] })),

    // transactional email
    sender: z
      .object({
        email: z.string().default("").meta({ placeholder: "sender@example.com" }),
        name: z.string().optional().meta({ placeholder: "Sender name" }),
      })
      .default({ email: "" })
      .meta({
        ...on({ transactionalEmail: ["send"] }),
        description: "The sender of the email",
      }),
    to: z
      .array(recipient)
      .default([])
      .meta({
        ...on({ transactionalEmail: ["send"] }),
        description: "The recipients of the email",
        requiredWhenShown: true,
      }),
    subject: z
      .string()
      .optional()
      .meta({
        ...on({ transactionalEmail: ["send"] }),
        description: "The subject of the email. Required when Template ID is not set",
      }),
    htmlContent: z
      .string()
      .optional()
      .meta({
        ...on({ transactionalEmail: ["send"] }),
        ui: "code",
        title: "HTML Content",
        description: "The HTML body of the email",
      }),
    textContent: z
      .string()
      .optional()
      .meta({
        ...on({ transactionalEmail: ["send"] }),
        ui: "code",
        title: "Text Content",
        description: "The plain text body of the email",
      }),
    templateId: z
      .number()
      .int()
      .positive()
      .optional()
      .meta({
        ...on({ transactionalEmail: ["send"] }),
        title: "Template ID",
        description: "The ID of a Brevo template. When set, the template provides the content",
      }),
    params: z
      .record(z.string(), z.unknown())
      .default({})
      .meta({
        ...on({ transactionalEmail: ["send"] }),
        ui: "fields",
        description: "Template or message parameters",
      }),
    replyTo: recipient.optional().meta({
      ...on({ transactionalEmail: ["send"] }),
      title: "Reply To",
      description: "The reply-to address",
    }),
    tags: z
      .array(z.string())
      .default([])
      .meta({
        ...on({ transactionalEmail: ["send"] }),
        description: "Tags to categorize the email",
      }),

    // lists
    returnAll: z.boolean().default(false).meta(isList),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(50)
      .meta({
        showWhen: isList.showWhen.map((rule) => ({ ...rule, returnAll: [false] })),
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
    if (config.resource === "transactionalEmail" && config.operation === "send") {
      if (!config.sender?.email?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["sender", "email"],
          message: 'transactionalEmail.send needs "sender.email"',
        });
      }
      if (!config.to || config.to.length === 0) {
        context.addIssue({
          code: "custom",
          path: ["to"],
          message: 'transactionalEmail.send needs at least one "to" recipient',
        });
      }
      if (!config.templateId && !config.subject?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["subject"],
          message: 'transactionalEmail.send needs "subject" when there is no "templateId"',
        });
      }
      if (!config.templateId && !config.htmlContent && !config.textContent) {
        context.addIssue({
          code: "custom",
          path: ["htmlContent"],
          message: 'transactionalEmail.send needs "templateId", "htmlContent", or "textContent"',
        });
      }
    }
  });

export type BrevoConfig = z.output<typeof brevoConfig>;
