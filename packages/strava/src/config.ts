// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["activity", "athlete", "club"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  activity: ["get", "getAll", "create"],
  athlete: ["get"],
  club: ["get", "getAll"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const stravaConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("activity")
      .meta({
        labels: {
          activity: "Activity",
          athlete: "Athlete",
          club: "Club",
        },
        hints: {
          activity: "Get, list, or create activities",
          athlete: "Get athlete profiles",
          club: "Get or list clubs",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getAll")
      .meta({
        labels: {
          get: "Get",
          getAll: "Get All",
          create: "Create",
        },
        hints: {
          get: "Get one item by ID",
          getAll: "List items",
          create: "Create an activity",
        },
      }),
    activityId: z
      .string()
      .optional()
      .meta({
        ...on("activity", "get"),
        title: "Activity ID",
        description: "The ID of the activity",
        requiredWhenShown: true,
      }),
    clubId: z
      .string()
      .optional()
      .meta({
        ...on("club", "get"),
        title: "Club ID",
        description: "The ID of the club",
        requiredWhenShown: true,
      }),
    page: z
      .number()
      .int()
      .min(1)
      .default(1)
      .meta({
        ...on(["activity", "club"], "getAll"),
        title: "Page",
        description: "Page number to fetch",
      }),
    perPage: z
      .number()
      .int()
      .min(1)
      .max(200)
      .default(30)
      .meta({
        ...on(["activity", "club"], "getAll"),
        title: "Per Page",
        description: "Number of results per page (1-200)",
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on("activity", "create"),
        title: "Name",
        description: "The name of the activity",
        requiredWhenShown: true,
      }),
    sportType: z
      .string()
      .optional()
      .meta({
        ...on("activity", "create"),
        title: "Sport Type",
        description: "The sport type, for example Run, Ride, or Swim",
        requiredWhenShown: true,
      }),
    startDateLocal: z
      .string()
      .optional()
      .meta({
        ...on("activity", "create"),
        title: "Start Date (Local)",
        description: "ISO 8601 local start date and time, for example 2026-12-03T10:15:30Z",
        requiredWhenShown: true,
      }),
    elapsedTime: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("activity", "create"),
        title: "Elapsed Time",
        description: "Elapsed time in seconds",
        requiredWhenShown: true,
      }),
    description: z
      .string()
      .optional()
      .meta({
        ...on("activity", "create"),
        ui: "textarea",
        title: "Description",
        description: "Description of the activity",
      }),
    distance: z
      .number()
      .min(0)
      .optional()
      .meta({
        ...on("activity", "create"),
        title: "Distance",
        description: "Distance in meters",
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

export type StravaConfig = z.output<typeof stravaConfig>;
