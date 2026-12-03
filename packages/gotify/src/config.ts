// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["message", "application"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  message: ["create", "getAll", "delete"],
  application: ["getAll"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const gotifyConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("message")
      .meta({
        labels: {
          message: "Message",
          application: "Application",
        },
        hints: {
          message: "Create, read, or delete messages",
          application: "List applications",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          getAll: "Get All",
          delete: "Delete",
        },
        hints: {
          create: "Create a message",
          getAll: "Get all items",
          delete: "Delete a message",
        },
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on("message", "create"),
        title: "Title",
        description: "The message title",
      }),
    message: z
      .string()
      .optional()
      .meta({
        ...on("message", "create"),
        ui: "textarea",
        title: "Message",
        description: "The message content",
        requiredWhenShown: true,
      }),
    priority: z
      .number()
      .int()
      .min(0)
      .max(10)
      .default(5)
      .meta({
        ...on("message", "create"),
        title: "Priority",
        description: "Message priority from 0 to 10",
      }),
    extras: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...on("message", "create"),
        title: "Extras",
        description: "Extra data sent with the message",
      }),
    messageId: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on("message", "delete"),
        title: "Message ID",
        description: "The ID of the message to delete",
        requiredWhenShown: true,
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .meta({
        ...on("message", "getAll"),
        title: "Limit",
        description: "Maximum number of messages to return",
      }),
    since: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("message", "getAll"),
        title: "Since",
        description: "Return messages with an ID lower than this value",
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

export type GotifyConfig = z.output<typeof gotifyConfig>;
