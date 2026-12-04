// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["message", "draft", "folder"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  message: ["list", "get", "send", "reply"],
  draft: ["create", "send"],
  folder: ["list"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const BODY_TYPES = ["text", "html"] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

/** Show a field for each pair of a resource and its operations. */
const onEach = (...rules: [Resource, ...string[]][]) => ({
  showWhen: rules.map(([resource, ...operation]) => ({ resource: [resource], operation })),
});

/** The operations that take a message ID: read, reply, and send a draft. */
const BY_ID = [
  ["message", "get", "reply"],
  ["draft", "send"],
] as [Resource, ...string[]][];
/** The operations that build a new message: send it, or create a draft. */
const NEW_MESSAGE = [
  ["message", "send"],
  ["draft", "create"],
] as [Resource, ...string[]][];

export const outlookConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("message")
      .meta({
        labels: {
          message: "Message",
          draft: "Draft",
          folder: "Folder",
        },
        hints: {
          message: "Read, send, and reply to messages",
          draft: "Create and send drafts",
          folder: "List mail folders",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          get: "Get",
          send: "Send",
          reply: "Reply",
          create: "Create",
        },
        hints: {
          list: "List items",
          get: "Get an item by ID",
          send: "Send an item",
          reply: "Reply to a message",
          create: "Create an item",
        },
      }),
    messageId: z
      .string()
      .optional()
      .meta({
        ...onEach(...BY_ID),
        title: "Message ID",
        description: "The Microsoft Graph message ID",
        requiredWhenShown: true,
      }),
    folderId: z
      .string()
      .default("Inbox")
      .meta({
        ...on("message", "list"),
        title: "Folder ID",
        description:
          'The mail folder ID or well-known name, for example "Inbox", "SentItems", or "Drafts"',
      }),
    to: z
      .string()
      .optional()
      .meta({
        ...onEach(...NEW_MESSAGE),
        title: "To",
        description: "Recipient email addresses, separated by commas",
        requiredWhenShown: true,
      }),
    cc: z
      .string()
      .optional()
      .meta({
        ...onEach(...NEW_MESSAGE),
        title: "CC",
        description: "CC email addresses, separated by commas",
      }),
    bcc: z
      .string()
      .optional()
      .meta({
        ...onEach(...NEW_MESSAGE),
        title: "BCC",
        description: "BCC email addresses, separated by commas",
      }),
    subject: z
      .string()
      .optional()
      .meta({
        ...onEach(...NEW_MESSAGE),
        title: "Subject",
        description: "The message subject",
        requiredWhenShown: true,
      }),
    bodyType: z
      .enum(BODY_TYPES)
      .default("text")
      .meta({
        ...onEach(["message", "get", "send"], ["draft", "create"]),
        title: "Body Type",
        description: "The message body format",
        labels: {
          text: "Text",
          html: "HTML",
        },
        hints: {
          text: "Plain text body",
          html: "HTML body",
        },
      }),
    body: z
      .string()
      .optional()
      .meta({
        ...onEach(...NEW_MESSAGE),
        title: "Body",
        description: "The message body content",
      }),
    comment: z
      .string()
      .optional()
      .meta({
        ...on("message", "reply"),
        title: "Comment",
        description: "The reply comment to include above the original message",
      }),
    saveToSentItems: z
      .boolean()
      .default(true)
      .meta({
        ...on("message", "send"),
        title: "Save to Sent Items",
        description: "Save the sent message in Sent Items",
      }),
    top: z
      .number()
      .int()
      .min(1)
      .max(1000)
      .default(10)
      .meta({
        ...on(["message", "folder"], "list"),
        title: "Top",
        description: "Maximum number of items to return per page",
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...on(["message", "folder"], "list"),
        title: "Return All",
        description: "Follow pagination to return all items",
      }),
    filter: z
      .string()
      .optional()
      .meta({
        ...on("message", "list"),
        title: "Filter",
        description: 'An OData $filter expression, for example "isRead eq false"',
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
    if (
      (op === "message.get" || op === "message.reply" || op === "draft.send") &&
      !config.messageId?.trim()
    ) {
      context.addIssue({
        code: "custom",
        path: ["messageId"],
        message: `"${op}" needs "messageId"`,
      });
    }
    if ((op === "message.send" || op === "draft.create") && !config.to?.trim()) {
      context.addIssue({ code: "custom", path: ["to"], message: `"${op}" needs "to"` });
    }
    if ((op === "message.send" || op === "draft.create") && !config.subject?.trim()) {
      context.addIssue({ code: "custom", path: ["subject"], message: `"${op}" needs "subject"` });
    }
  });

export type OutlookConfig = z.output<typeof outlookConfig>;
