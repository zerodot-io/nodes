// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["message"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  message: ["publish", "get"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const ntfyConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("message")
      .meta({
        labels: {
          message: "Message",
        },
        hints: {
          message: "Publish and read topic messages",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("publish")
      .meta({
        labels: {
          publish: "Publish",
          get: "Get",
        },
        hints: {
          publish: "Publish a notification to a topic",
          get: "Fetch cached messages from a topic",
        },
      }),
    topic: z
      .string()
      .optional()
      .meta({
        ...on("message", "publish", "get"),
        title: "Topic",
        description: "The ntfy topic name",
        requiredWhenShown: true,
      }),
    message: z
      .string()
      .optional()
      .meta({
        ...on("message", "publish"),
        ui: "textarea",
        title: "Message",
        description: "The notification message body",
        requiredWhenShown: true,
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on("message", "publish"),
        title: "Title",
        description: "Optional notification title",
      }),
    priority: z
      .number()
      .int()
      .min(1)
      .max(5)
      .default(3)
      .meta({
        ...on("message", "publish"),
        title: "Priority",
        description: "Notification priority from 1 (min) to 5 (max)",
      }),
    tags: z
      .string()
      .optional()
      .meta({
        ...on("message", "publish"),
        title: "Tags",
        description: "Optional comma-separated tags or emoji shortcodes",
      }),
    since: z
      .string()
      .default("all")
      .meta({
        ...on("message", "get"),
        title: "Since",
        description: 'Fetch messages since this timestamp, duration, message ID, or "all"',
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(10_000)
      .default(100)
      .meta({
        ...on("message", "get"),
        title: "Limit",
        description: "Maximum number of cached messages to return",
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

export type NtfyConfig = z.output<typeof ntfyConfig>;
