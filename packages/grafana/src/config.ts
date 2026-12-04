// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["dashboard", "folder", "datasource", "annotation"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  dashboard: ["getByUid", "delete", "search", "createOrUpdate"],
  folder: ["list", "getByUid", "create", "update", "delete"],
  datasource: ["list", "getByUid", "create", "update", "delete"],
  annotation: ["list", "create", "delete"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const grafanaConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("dashboard")
      .meta({
        labels: {
          dashboard: "Dashboard",
          folder: "Folder",
          datasource: "Datasource",
          annotation: "Annotation",
        },
        hints: {
          dashboard: "Get, delete, search, or create/update dashboards",
          folder: "List, get, create, update, or delete folders",
          datasource: "List, get, create, update, or delete datasources",
          annotation: "List, create, or delete annotations",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("search")
      .meta({
        labels: {
          getByUid: "Get by UID",
          delete: "Delete",
          search: "Search",
          createOrUpdate: "Create or Update",
          list: "List",
          create: "Create",
          update: "Update",
        },
        hints: {
          getByUid: "Get one item by UID",
          delete: "Delete an item",
          search: "Search dashboards",
          createOrUpdate: "Create a dashboard or update an existing one",
          list: "List items",
          create: "Create a new item",
          update: "Update an existing item",
        },
      }),
    uid: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["dashboard"], operation: ["getByUid", "delete"] },
          { resource: ["folder"], operation: ["getByUid", "update", "delete"] },
          { resource: ["datasource"], operation: ["getByUid", "update", "delete"] },
        ],
        title: "UID",
        description: "The resource UID",
        requiredWhenShown: true,
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on("dashboard", "search"),
        title: "Query",
        description: "Search query for dashboard titles",
      }),
    folderUIDs: z
      .string()
      .optional()
      .meta({
        ...on("dashboard", "search"),
        title: "Folder UIDs",
        description: "Comma-separated folder UIDs to search within",
      }),
    folderUid: z
      .string()
      .optional()
      .meta({
        ...on("dashboard", "createOrUpdate"),
        title: "Folder UID",
        description: "UID of the folder to place the dashboard in",
      }),
    overwrite: z
      .boolean()
      .default(false)
      .meta({
        ...on("dashboard", "createOrUpdate"),
        title: "Overwrite",
        description: "Overwrite an existing dashboard with the same UID",
      }),
    message: z
      .string()
      .optional()
      .meta({
        ...on("dashboard", "createOrUpdate"),
        title: "Message",
        description: "Commit message for the dashboard version",
      }),
    dashboard: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...on("dashboard", "createOrUpdate"),
        title: "Dashboard",
        description: "The dashboard JSON object to create or update",
        requiredWhenShown: true,
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on("folder", "create", "update"),
        title: "Title",
        description: "The folder title",
        requiredWhenShown: true,
      }),
    folderUidForCreate: z
      .string()
      .optional()
      .meta({
        ...on("folder", "create"),
        title: "Folder UID",
        description: "Optional UID for the new folder",
      }),
    version: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("folder", "update"),
        title: "Version",
        description: "Current folder version for optimistic concurrency",
      }),
    datasource: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...on("datasource", "create", "update"),
        title: "Datasource",
        description: "The datasource JSON object",
        requiredWhenShown: true,
      }),
    from: z
      .number()
      .int()
      .optional()
      .meta({
        ...on("annotation", "list"),
        title: "From",
        description: "Start time in epoch milliseconds",
      }),
    to: z
      .number()
      .int()
      .optional()
      .meta({
        ...on("annotation", "list"),
        title: "To",
        description: "End time in epoch milliseconds",
      }),
    dashboardUID: z
      .string()
      .optional()
      .meta({
        ...on("annotation", "list", "create"),
        title: "Dashboard UID",
        description: "Dashboard UID to filter or attach the annotation to",
      }),
    panelId: z
      .number()
      .int()
      .optional()
      .meta({
        ...on("annotation", "create"),
        title: "Panel ID",
        description: "Panel ID to attach the annotation to",
      }),
    time: z
      .number()
      .int()
      .optional()
      .meta({
        ...on("annotation", "create"),
        title: "Time",
        description: "Annotation time in epoch milliseconds",
        requiredWhenShown: true,
      }),
    timeEnd: z
      .number()
      .int()
      .optional()
      .meta({
        ...on("annotation", "create"),
        title: "Time End",
        description: "Annotation end time in epoch milliseconds",
      }),
    tags: z
      .string()
      .optional()
      .meta({
        ...on("annotation", "list", "create"),
        title: "Tags",
        description: "Comma-separated tags",
      }),
    text: z
      .string()
      .optional()
      .meta({
        ...on("annotation", "create"),
        title: "Text",
        description: "Annotation text",
        requiredWhenShown: true,
      }),
    annotationId: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on("annotation", "delete"),
        title: "Annotation ID",
        description: "The annotation ID to delete",
        requiredWhenShown: true,
      }),
    page: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        showWhen: [
          { resource: ["dashboard"], operation: ["search"] },
          { resource: ["folder"], operation: ["list"] },
        ],
        title: "Page",
        description: "Page number of results to return, starting at 1",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .optional()
      .meta({
        showWhen: [
          { resource: ["dashboard"], operation: ["search"] },
          { resource: ["folder"], operation: ["list"] },
          { resource: ["annotation"], operation: ["list"] },
        ],
        title: "Limit",
        description: "Maximum number of results to return",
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

    const needsUid =
      (config.resource === "dashboard" && ["getByUid", "delete"].includes(config.operation)) ||
      (config.resource === "folder" &&
        ["getByUid", "update", "delete"].includes(config.operation)) ||
      (config.resource === "datasource" &&
        ["getByUid", "update", "delete"].includes(config.operation));
    if (needsUid && !config.uid?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["uid"],
        message: `"${config.resource}.${config.operation}" needs a UID`,
      });
    }

    if (config.resource === "dashboard" && config.operation === "createOrUpdate") {
      if (!config.dashboard || typeof config.dashboard !== "object") {
        context.addIssue({
          code: "custom",
          path: ["dashboard"],
          message: "Dashboard createOrUpdate needs a dashboard object",
        });
      }
    }

    if (config.resource === "folder" && ["create", "update"].includes(config.operation)) {
      if (!config.title?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["title"],
          message: `Folder ${config.operation} needs a title`,
        });
      }
    }

    if (config.resource === "datasource" && ["create", "update"].includes(config.operation)) {
      if (!config.datasource || typeof config.datasource !== "object") {
        context.addIssue({
          code: "custom",
          path: ["datasource"],
          message: `Datasource ${config.operation} needs a datasource object`,
        });
      }
    }

    if (config.resource === "annotation" && config.operation === "create") {
      if (config.time === undefined) {
        context.addIssue({
          code: "custom",
          path: ["time"],
          message: "Annotation create needs a time",
        });
      }
      if (!config.text?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["text"],
          message: "Annotation create needs text",
        });
      }
    }

    if (config.resource === "annotation" && config.operation === "delete") {
      if (config.annotationId === undefined) {
        context.addIssue({
          code: "custom",
          path: ["annotationId"],
          message: "Annotation delete needs an annotation ID",
        });
      }
    }
  });

export type GrafanaConfig = z.output<typeof grafanaConfig>;
