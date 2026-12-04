// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["task", "list", "space", "folder"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  task: ["create", "get", "getMany", "update", "delete"],
  list: ["get", "getAll"],
  space: ["getAll"],
  folder: ["getAll"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const clickupConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("task")
      .meta({
        labels: {
          task: "Task",
          list: "List",
          space: "Space",
          folder: "Folder",
        },
        hints: {
          task: "Create, get, update, or delete tasks",
          list: "Get lists",
          space: "Get spaces in a workspace",
          folder: "Get folders in a space",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          getMany: "Get Many",
          update: "Update",
          delete: "Delete",
          getAll: "Get All",
        },
        hints: {
          create: "Create a task",
          get: "Get one item by ID",
          getMany: "Get many tasks from a list",
          update: "Update a task",
          delete: "Delete a task",
          getAll: "Get all items",
        },
      }),
    taskId: z
      .string()
      .optional()
      .meta({
        ...on("task", "get", "update", "delete"),
        title: "Task ID",
        description: "The ID of the task",
        requiredWhenShown: true,
      }),
    listId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["task"], operation: ["create", "getMany"] },
          { resource: ["list"], operation: ["get"] },
        ],
        title: "List ID",
        description: "The ID of the list",
        requiredWhenShown: true,
      }),
    spaceId: z
      .string()
      .optional()
      .meta({
        ...on(["list", "folder"], "getAll"),
        title: "Space ID",
        description: "The ID of the space. For List Get All, used when no folder ID is provided",
        requiredWhen: [
          { resource: ["folder"], operation: ["getAll"] },
          { resource: ["list"], folderId: [{ _cnd: { exists: false } }, ""] },
        ],
      }),
    folderId: z
      .string()
      .optional()
      .meta({
        ...on("list", "getAll"),
        title: "Folder ID",
        description: "Optional folder ID. When provided, lists from this folder are returned",
      }),
    teamId: z
      .string()
      .optional()
      .meta({
        ...on("space", "getAll"),
        title: "Workspace ID",
        description: "The ClickUp workspace (team) ID",
        requiredWhenShown: true,
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Name",
        description: "The task name",
      }),
    description: z
      .string()
      .optional()
      .meta({
        ...on("task", "create", "update"),
        ui: "textarea",
        title: "Description",
        description: "Plain text task description",
      }),
    markdownContent: z
      .string()
      .optional()
      .meta({
        ...on("task", "create", "update"),
        ui: "textarea",
        title: "Markdown Content",
        description: "Task description in Markdown",
      }),
    status: z
      .string()
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Status",
        description: 'The task status name, for example "to do" or "in progress"',
      }),
    priority: z
      .number()
      .int()
      .min(1)
      .max(4)
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Priority",
        description: "Task priority: 1 urgent, 2 high, 3 normal, 4 low",
      }),
    archived: z
      .boolean()
      .default(false)
      .meta({
        ...on("task", "getMany"),
        title: "Archived",
        description: "Include archived tasks",
      }),
    page: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("task", "getMany"),
        title: "Page",
        description: "Page number for pagination, starting at 0",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .meta({
        ...on("task", "getMany"),
        title: "Limit",
        description:
          "Maximum number of tasks to return from the page. ClickUp returns 100 per page",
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
    if (config.resource === "task" && config.operation === "create" && !config.name?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["name"],
        message: "Task create needs a name",
      });
    }
  });

export type ClickUpConfig = z.output<typeof clickupConfig>;
