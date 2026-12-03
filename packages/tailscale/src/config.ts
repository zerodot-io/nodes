// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["device", "dns"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  device: ["list", "get", "authorize", "delete"],
  dns: ["getNameservers"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const tailscaleConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("device")
      .meta({
        labels: {
          device: "Device",
          dns: "DNS",
        },
        hints: {
          device: "List, get, authorize, or delete devices",
          dns: "Read DNS settings for the tailnet",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          get: "Get",
          authorize: "Authorize",
          delete: "Delete",
          getNameservers: "Get Nameservers",
        },
        hints: {
          list: "List devices in the tailnet",
          get: "Get one device by ID",
          authorize: "Authorize a device",
          delete: "Delete a device",
          getNameservers: "Get the global DNS nameservers for the tailnet",
        },
      }),
    deviceId: z
      .string()
      .optional()
      .meta({
        ...on("device", "get", "authorize", "delete"),
        title: "Device ID",
        description: "The Tailscale device ID",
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
  });

export type TailscaleConfig = z.output<typeof tailscaleConfig>;
