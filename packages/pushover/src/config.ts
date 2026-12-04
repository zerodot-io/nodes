// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["message", "user", "receipt"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  message: ["send"],
  user: ["validate"],
  receipt: ["get", "cancel"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const PRIORITIES = [-2, -1, 0, 1, 2] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const pushoverConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("message")
      .meta({
        labels: {
          message: "Message",
          user: "User",
          receipt: "Receipt",
        },
        hints: {
          message: "Send push notifications",
          user: "Validate a user or group key",
          receipt: "Check or cancel emergency receipt status",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("send")
      .meta({
        labels: {
          send: "Send",
          validate: "Validate",
          get: "Get",
          cancel: "Cancel",
        },
        hints: {
          send: "Send a push notification",
          validate: "Validate a user or group key and optional device",
          get: "Get the status of an emergency receipt",
          cancel: "Cancel retries for an emergency receipt",
        },
      }),
    userKey: z
      .string()
      .optional()
      .meta({
        ...on(["message", "user"], "send", "validate"),
        title: "User Key",
        description: "Optional user or group key override. Defaults to the credential user key",
      }),
    message: z
      .string()
      .optional()
      .meta({
        ...on("message", "send"),
        title: "Message",
        description: "The notification message body",
        requiredWhenShown: true,
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on("message", "send"),
        title: "Title",
        description: "Optional notification title",
      }),
    device: z
      .string()
      .optional()
      .meta({
        ...on(["message", "user"], "send", "validate"),
        title: "Device",
        description: "Optional device name or comma-separated device names",
      }),
    priority: z
      .union([z.literal(-2), z.literal(-1), z.literal(0), z.literal(1), z.literal(2)])
      .default(0)
      .meta({
        ...on("message", "send"),
        title: "Priority",
        description:
          "Message priority. Emergency priority (2) requires Retry and Expire and returns a receipt",
        labels: {
          "-2": "Lowest (-2)",
          "-1": "Low (-1)",
          "0": "Normal (0)",
          "1": "High (1)",
          "2": "Emergency (2)",
        },
      }),
    sound: z
      .string()
      .optional()
      .meta({
        ...on("message", "send"),
        title: "Sound",
        description: "Optional notification sound name",
      }),
    html: z
      .boolean()
      .default(false)
      .meta({
        ...on("message", "send"),
        title: "HTML",
        description: "Enable HTML formatting. Mutually exclusive with Monospace",
      }),
    monospace: z
      .boolean()
      .default(false)
      .meta({
        ...on("message", "send"),
        title: "Monospace",
        description: "Enable monospace formatting. Mutually exclusive with HTML",
      }),
    url: z
      .string()
      .optional()
      .meta({
        ...on("message", "send"),
        title: "URL",
        description: "Optional supplementary URL",
      }),
    urlTitle: z
      .string()
      .optional()
      .meta({
        ...on("message", "send"),
        title: "URL Title",
        description: "Optional title for the supplementary URL",
      }),
    timestamp: z
      .number()
      .int()
      .optional()
      .meta({
        ...on("message", "send"),
        title: "Timestamp",
        description: "Optional Unix timestamp for the message",
      }),
    ttl: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("message", "send"),
        title: "TTL",
        description: "Optional time to live in seconds",
      }),
    retry: z
      .number()
      .int()
      .min(30)
      .optional()
      .meta({
        ...on("message", "send"),
        title: "Retry",
        description:
          "Emergency retry interval in seconds. Required for emergency priority, minimum 30",
      }),
    expire: z
      .number()
      .int()
      .min(1)
      .max(10800)
      .optional()
      .meta({
        ...on("message", "send"),
        title: "Expire",
        description:
          "Emergency expiration in seconds. Required for emergency priority, maximum 10800",
      }),
    callback: z
      .string()
      .optional()
      .meta({
        ...on("message", "send"),
        title: "Callback",
        description: "Optional callback URL for emergency priority acknowledgements",
      }),
    tags: z
      .string()
      .optional()
      .meta({
        ...on("message", "send"),
        title: "Tags",
        description: "Optional comma-separated tags for emergency receipts",
      }),
    receipt: z
      .string()
      .optional()
      .meta({
        ...on("receipt", "get", "cancel"),
        title: "Receipt",
        description: "Emergency receipt ID",
        requiredWhenShown: true,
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

    if (config.resource === "message" && config.operation === "send") {
      if (!config.message?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["message"],
          message: "Message send needs a message",
        });
      }
      if (config.html && config.monospace) {
        context.addIssue({
          code: "custom",
          path: ["monospace"],
          message: "HTML and monospace cannot both be enabled",
        });
      }
      if (config.priority === 2) {
        if (config.retry === undefined) {
          context.addIssue({
            code: "custom",
            path: ["retry"],
            message: "Emergency priority requires retry (minimum 30 seconds)",
          });
        }
        if (config.expire === undefined) {
          context.addIssue({
            code: "custom",
            path: ["expire"],
            message: "Emergency priority requires expire (maximum 10800 seconds)",
          });
        }
      }
    }

    if (
      config.resource === "receipt" &&
      (config.operation === "get" || config.operation === "cancel") &&
      !config.receipt?.trim()
    ) {
      context.addIssue({
        code: "custom",
        path: ["receipt"],
        message: `Receipt ${config.operation} needs a receipt`,
      });
    }
  });

export type PushoverConfig = z.output<typeof pushoverConfig>;
