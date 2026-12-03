// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["collection", "member", "group", "event"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  collection: ["list", "get"],
  member: ["list"],
  group: ["list"],
  event: ["list"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const bitwardenConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("collection")
      .meta({
        labels: {
          collection: "Collection",
          member: "Member",
          group: "Group",
          event: "Event",
        },
        hints: {
          collection: "List collections or get one by ID",
          member: "List organization members",
          group: "List organization groups",
          event: "List organization events",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          get: "Get",
        },
        hints: {
          list: "List items",
          get: "Get one item by ID",
        },
      }),
    collectionId: z
      .string()
      .optional()
      .meta({
        ...on("collection", "get"),
        title: "Collection ID",
        description: "The ID of the collection",
        requiredWhenShown: true,
      }),
    start: z
      .string()
      .optional()
      .meta({
        ...on("event", "list"),
        title: "Start",
        description: "Start date-time in ISO 8601 format, for example 2026-01-01T00:00:00.000Z",
      }),
    end: z
      .string()
      .optional()
      .meta({
        ...on("event", "list"),
        title: "End",
        description: "End date-time in ISO 8601 format, for example 2026-01-31T23:59:59.999Z",
      }),
    continuationToken: z
      .string()
      .optional()
      .meta({
        ...on(["collection", "member", "group", "event"], "list"),
        title: "Continuation Token",
        description: "Pagination token from a previous list response",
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

export type BitwardenConfig = z.output<typeof bitwardenConfig>;
