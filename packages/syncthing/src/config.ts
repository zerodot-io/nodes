// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["system", "folder", "device"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  system: ["status"],
  folder: ["list", "get", "rescan"],
  device: ["list", "get"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const syncthingConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("system")
      .meta({
        labels: {
          system: "System",
          folder: "Folder",
          device: "Device",
        },
        hints: {
          system: "Get Syncthing system status",
          folder: "List, get, or rescan folders",
          device: "List or get devices",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("status")
      .meta({
        labels: {
          status: "Get Status",
          list: "List",
          get: "Get",
          rescan: "Rescan",
        },
        hints: {
          status: "Get system status information",
          list: "List all items",
          get: "Get one item by ID",
          rescan: "Trigger a folder rescan",
        },
      }),
    folderId: z
      .string()
      .optional()
      .meta({
        ...on("folder", "get", "rescan"),
        title: "Folder ID",
        description: "The Syncthing folder ID",
        requiredWhenShown: true,
      }),
    deviceId: z
      .string()
      .optional()
      .meta({
        ...on("device", "get"),
        title: "Device ID",
        description: "The Syncthing device ID",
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

export type SyncthingConfig = z.output<typeof syncthingConfig>;
