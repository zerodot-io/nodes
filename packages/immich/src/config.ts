// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["asset", "album", "user"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  asset: ["get", "getAll", "search"],
  album: ["getAll", "get"],
  user: ["getMe"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const immichConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("asset")
      .meta({
        labels: {
          asset: "Asset",
          album: "Album",
          user: "User",
        },
        hints: {
          asset: "Get, list, or search assets",
          album: "List or get albums",
          user: "Get user information",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getAll")
      .meta({
        labels: {
          get: "Get",
          getAll: "Get All",
          search: "Search",
          getMe: "Get Current User",
        },
        hints: {
          get: "Get one item by ID",
          getAll: "List items",
          search: "Search assets by text query",
          getMe: "Get the authenticated user",
        },
      }),
    assetId: z
      .string()
      .optional()
      .meta({
        ...on("asset", "get"),
        title: "Asset ID",
        description: "The ID of the asset",
        requiredWhenShown: true,
      }),
    albumId: z
      .string()
      .optional()
      .meta({
        ...on("album", "get"),
        title: "Album ID",
        description: "The ID of the album",
        requiredWhenShown: true,
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on("asset", "search"),
        title: "Query",
        description: "Text to search for in assets",
        requiredWhenShown: true,
      }),
    size: z
      .number()
      .int()
      .min(1)
      .max(100)
      .default(25)
      .meta({
        ...on("asset", "getAll", "search"),
        title: "Size",
        description: "Number of results per page (1-100)",
      }),
    page: z
      .number()
      .int()
      .min(1)
      .default(1)
      .meta({
        ...on("asset", "getAll", "search"),
        title: "Page",
        description: "Page number for paginated results",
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

export type ImmichConfig = z.output<typeof immichConfig>;
