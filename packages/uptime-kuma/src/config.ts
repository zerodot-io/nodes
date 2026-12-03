// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["statusPage", "push"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  statusPage: ["get", "getHeartbeat"],
  push: ["send"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const ukConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("statusPage")
      .meta({
        labels: {
          statusPage: "Status Page",
          push: "Push",
        },
        hints: {
          statusPage: "Read public status page data",
          push: "Send a heartbeat to a Push monitor",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("get")
      .meta({
        labels: {
          get: "Get",
          getHeartbeat: "Get Heartbeat",
          send: "Send",
        },
        hints: {
          get: "Get a public status page by slug",
          getHeartbeat: "Get heartbeat data for a public status page",
          send: "Send a Push monitor heartbeat",
        },
      }),
    slug: z
      .string()
      .optional()
      .meta({
        ...on("statusPage", "get", "getHeartbeat"),
        title: "Slug",
        description: "The status page slug from the status page URL",
        requiredWhenShown: true,
      }),
    pushToken: z
      .string()
      .optional()
      .meta({
        ...on("push", "send"),
        title: "Push Token",
        description: "The push token from the Push monitor URL in Uptime Kuma",
        requiredWhenShown: true,
      }),
    status: z
      .enum(["up", "down"])
      .default("up")
      .meta({
        ...on("push", "send"),
        title: "Status",
        description: "The monitor status to report",
        labels: {
          up: "Up",
          down: "Down",
        },
      }),
    msg: z
      .string()
      .optional()
      .meta({
        ...on("push", "send"),
        title: "Message",
        description: "Optional message sent with the heartbeat",
      }),
    ping: z
      .number()
      .min(0)
      .optional()
      .meta({
        ...on("push", "send"),
        title: "Ping (ms)",
        description: "Optional response time in milliseconds",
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

export type UKConfig = z.output<typeof ukConfig>;
