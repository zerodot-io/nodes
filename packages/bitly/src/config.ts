// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["bitlink"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  bitlink: ["create", "get", "update", "getMany", "getClicksSummary"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const UNITS = ["minute", "hour", "day", "week", "month"] as const;
const ARCHIVED_FILTERS = ["on", "off", "both"] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const bitlyConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("bitlink")
      .meta({
        labels: {
          bitlink: "Bitlink",
        },
        hints: {
          bitlink: "Create, manage, list, and measure Bitly links",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          update: "Update",
          getMany: "Get Many",
          getClicksSummary: "Get Clicks Summary",
        },
        hints: {
          create: "Create a bitlink",
          get: "Get a bitlink by ID",
          update: "Update a bitlink",
          getMany: "List bitlinks in a group",
          getClicksSummary: "Get rolled-up click counts for a bitlink",
        },
      }),
    bitlink: z
      .string()
      .optional()
      .meta({
        ...on("bitlink", "get", "update", "getClicksSummary"),
        title: "Bitlink",
        description: "The bitlink ID in domain/hash format, for example bit.ly/abc123",
        requiredWhenShown: true,
      }),
    longUrl: z
      .string()
      .optional()
      .meta({
        ...on("bitlink", "create", "update"),
        title: "Long URL",
        description: "The destination URL. Required when creating a bitlink",
        requiredWhen: { resource: ["bitlink"], operation: ["create"] },
      }),
    domain: z
      .string()
      .optional()
      .meta({
        ...on("bitlink", "create"),
        title: "Domain",
        description:
          "The short domain. Leave empty to let Bitly use its default, bit.ly. A custom domain must be attached to your Bitly account",
      }),
    groupGuid: z
      .string()
      .optional()
      .meta({
        ...on("bitlink", "create", "getMany"),
        title: "Group GUID",
        description:
          "The Bitly group GUID. Required when listing bitlinks by group. Optional when creating a bitlink",
        requiredWhen: { resource: ["bitlink"], operation: ["getMany"] },
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on("bitlink", "create", "update"),
        title: "Title",
        description: "The bitlink title",
      }),
    tags: z
      .array(z.string())
      .optional()
      .meta({
        ...on("bitlink", "create", "update"),
        title: "Tags",
        description: "Tags to apply to the bitlink",
      }),
    archived: z
      .boolean()
      .optional()
      .meta({
        ...on("bitlink", "update"),
        title: "Archived",
        description: "Whether the bitlink is archived",
      }),
    archivedFilter: z
      .enum(ARCHIVED_FILTERS)
      .default("off")
      .meta({
        ...on("bitlink", "getMany"),
        title: "Archived Filter",
        description: "Whether to include archived bitlinks when listing",
        labels: {
          on: "Archived only",
          off: "Active only",
          both: "Both",
        },
      }),
    size: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .meta({
        ...on("bitlink", "getMany"),
        title: "Size",
        description: "Number of bitlinks to return",
      }),
    searchAfter: z
      .string()
      .optional()
      .meta({
        ...on("bitlink", "getMany"),
        title: "Search After",
        description: "Pagination token from a previous response",
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on("bitlink", "getMany"),
        title: "Query",
        description: "Search query to filter bitlinks",
      }),
    unit: z
      .enum(UNITS)
      .default("day")
      .meta({
        ...on("bitlink", "getClicksSummary"),
        title: "Unit",
        description: "Time unit for click counts",
      }),
    units: z
      .number()
      .int()
      .min(-1)
      .default(-1)
      .meta({
        ...on("bitlink", "getClicksSummary"),
        title: "Units",
        description: "Number of time units to query, or -1 for all units",
      }),
    unitReference: z
      .string()
      .optional()
      .meta({
        ...on("bitlink", "getClicksSummary"),
        title: "Unit Reference",
        description: "ISO-8601 timestamp for the most recent time to pull metrics",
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
    if (config.resource === "bitlink" && config.operation === "create" && !config.longUrl?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["longUrl"],
        message: "Bitlink create needs a long URL",
      });
    }
    if (
      config.resource === "bitlink" &&
      config.operation === "getMany" &&
      !config.groupGuid?.trim()
    ) {
      context.addIssue({
        code: "custom",
        path: ["groupGuid"],
        message: "Bitlink list needs a group GUID",
      });
    }
  });

export type BitlyConfig = z.output<typeof bitlyConfig>;
