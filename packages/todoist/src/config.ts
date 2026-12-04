// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["task", "project", "section", "label", "comment"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  task: ["getMany", "get", "create", "update", "close", "reopen", "move", "delete"],
  project: ["getMany", "get", "create", "update", "delete"],
  section: ["getMany", "get", "create", "update", "delete"],
  label: ["getMany", "get", "create", "update", "delete"],
  comment: ["getMany", "get", "create", "update", "delete"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const DURATION_UNITS = ["minute", "day"] as const;
const VIEW_STYLES = ["list", "board", "calendar"] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const todoistConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("task")
      .meta({
        labels: {
          task: "Task",
          project: "Project",
          section: "Section",
          label: "Label",
          comment: "Comment",
        },
        hints: {
          task: "Create, manage, move, and complete tasks",
          project: "Create, manage, and list projects",
          section: "Create, manage, and list sections",
          label: "Create, manage, and list labels",
          comment: "Create, manage, and list comments",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getMany")
      .meta({
        labels: {
          getMany: "Get Many",
          get: "Get",
          create: "Create",
          update: "Update",
          close: "Close",
          reopen: "Reopen",
          move: "Move",
          delete: "Delete",
        },
        hints: {
          getMany: "List items",
          get: "Get one item by ID",
          create: "Create a new item",
          update: "Update an existing item",
          close: "Close a task",
          reopen: "Reopen a task",
          move: "Move a task",
          delete: "Delete an item",
        },
      }),
    taskId: z
      .string()
      .optional()
      .meta({
        ...on(
          ["task", "comment"],
          "get",
          "getMany",
          "create",
          "update",
          "close",
          "reopen",
          "move",
          "delete",
        ),
        title: "Task ID",
        description: "The task ID. For comments, provide either taskId or projectId",
      }),
    projectId: z
      .string()
      .optional()
      .meta({
        ...on(
          ["task", "project", "section", "comment"],
          "getMany",
          "get",
          "create",
          "update",
          "delete",
          "move",
        ),
        title: "Project ID",
        description:
          "The project ID. Required for project get/update/delete, section create, comment getMany/create when using a project, and task move when moving to a project",
      }),
    sectionId: z
      .string()
      .optional()
      .meta({
        ...on(["task", "section"], "getMany", "get", "create", "update", "delete", "move"),
        title: "Section ID",
        description:
          "The section ID. Required for section get/update/delete, and task move when moving to a section",
      }),
    parentId: z
      .string()
      .optional()
      .meta({
        ...on("task", "getMany", "create", "move"),
        title: "Parent ID",
        description: "The parent task ID. For task move, use this to move under another task",
      }),
    labelId: z
      .string()
      .optional()
      .meta({
        ...on("label", "get", "update", "delete"),
        title: "Label ID",
        description: "The label ID",
        requiredWhenShown: true,
      }),
    commentId: z
      .string()
      .optional()
      .meta({
        ...on("comment", "get", "update", "delete"),
        title: "Comment ID",
        description: "The comment ID",
        requiredWhenShown: true,
      }),
    content: z
      .string()
      .optional()
      .meta({
        ...on(["task", "comment"], "create", "update"),
        title: "Content",
        description: "The content text. Required when creating a task or comment",
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on(["project", "section", "label"], "create", "update"),
        title: "Name",
        description: "The name. Required when creating a project, section, or label",
      }),
    description: z
      .string()
      .optional()
      .meta({
        ...on(["task", "project", "section"], "create", "update"),
        title: "Description",
        description: "The description",
      }),
    labels: z
      .array(z.string())
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Labels",
        description: "Label names. On update, this replaces the task's labels",
      }),
    label: z
      .string()
      .optional()
      .meta({
        ...on("task", "getMany"),
        title: "Label Filter",
        description: "Filter tasks by label name",
      }),
    priority: z
      .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Priority",
        description: "Task priority from 1 (normal) to 4 (urgent)",
        labels: {
          1: "P4 - Normal",
          2: "P3 - Medium",
          3: "P2 - High",
          4: "P1 - Urgent",
        },
      }),
    dueString: z
      .string()
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Due String",
        description: 'Human-readable due date, for example "tomorrow at 12"',
      }),
    dueDate: z
      .string()
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Due Date",
        description: "Due date in YYYY-MM-DD format",
      }),
    dueDatetime: z
      .string()
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Due Datetime",
        description: "Due datetime in RFC3339 format",
      }),
    dueLang: z
      .string()
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Due Language",
        description: "Language for parsing the due string, for example en",
      }),
    duration: z
      .number()
      .int()
      .positive()
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Duration",
        description: "Task duration amount",
      }),
    durationUnit: z
      .enum(DURATION_UNITS)
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Duration Unit",
        description: "Task duration unit",
      }),
    deadlineDate: z
      .string()
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Deadline Date",
        description: "Deadline date in YYYY-MM-DD format",
      }),
    assigneeId: z
      .string()
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Assignee ID",
        description: "User ID to assign the task to",
      }),
    color: z
      .string()
      .optional()
      .meta({
        ...on(["project", "label"], "create", "update"),
        title: "Color",
        description: "Color name",
      }),
    isFavorite: z
      .boolean()
      .optional()
      .meta({
        ...on(["project", "label"], "create", "update"),
        title: "Favorite",
        description: "Whether the item is a favorite",
      }),
    viewStyle: z
      .enum(VIEW_STYLES)
      .optional()
      .meta({
        ...on("project", "create", "update"),
        title: "View Style",
        description: "Project view style",
      }),
    sectionOrder: z
      .number()
      .int()
      .optional()
      .meta({
        ...on("section", "update"),
        title: "Section Order",
        description: "The section order",
      }),
    order: z
      .number()
      .int()
      .optional()
      .meta({
        ...on(["section", "label"], "create", "update"),
        title: "Order",
        description: "The item order",
      }),
    isCollapsed: z
      .boolean()
      .optional()
      .meta({
        ...on("section", "update"),
        title: "Collapsed",
        description: "Whether the section is collapsed",
      }),
    ids: z
      .array(z.string())
      .optional()
      .meta({
        ...on("task", "getMany"),
        title: "IDs",
        description: "Filter tasks by specific IDs",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .meta({
        ...on(["task", "project", "section", "label", "comment"], "getMany"),
        title: "Limit",
        description: "Maximum number of items to return (1-200)",
      }),
    cursor: z
      .string()
      .optional()
      .meta({
        ...on(["task", "project", "section", "label", "comment"], "getMany"),
        title: "Cursor",
        description: "Pagination cursor from a previous response",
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

    if (config.resource === "task") {
      if (
        ["get", "update", "close", "reopen", "move", "delete"].includes(config.operation) &&
        !config.taskId?.trim()
      ) {
        context.addIssue({ code: "custom", path: ["taskId"], message: "Task ID is required" });
      }
      if (config.operation === "create" && !config.content?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["content"],
          message: "Task create needs content",
        });
      }
      if (config.operation === "move") {
        const destinations = [config.projectId, config.sectionId, config.parentId].filter(
          (value) => typeof value === "string" && value.trim() !== "",
        );
        if (destinations.length !== 1) {
          context.addIssue({
            code: "custom",
            path: ["projectId"],
            message: "Task move needs exactly one of projectId, sectionId, or parentId",
          });
        }
      }
    }

    if (config.resource === "project") {
      if (["get", "update", "delete"].includes(config.operation) && !config.projectId?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["projectId"],
          message: "Project ID is required",
        });
      }
      if (config.operation === "create" && !config.name?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["name"],
          message: "Project create needs a name",
        });
      }
    }

    if (config.resource === "section") {
      if (["get", "update", "delete"].includes(config.operation) && !config.sectionId?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["sectionId"],
          message: "Section ID is required",
        });
      }
      if (config.operation === "create") {
        if (!config.name?.trim()) {
          context.addIssue({
            code: "custom",
            path: ["name"],
            message: "Section create needs a name",
          });
        }
        if (!config.projectId?.trim()) {
          context.addIssue({
            code: "custom",
            path: ["projectId"],
            message: "Section create needs a projectId",
          });
        }
      }
    }

    if (config.resource === "label" && config.operation === "create" && !config.name?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["name"],
        message: "Label create needs a name",
      });
    }

    if (config.resource === "comment") {
      if (config.operation === "getMany" || config.operation === "create") {
        const hasTask = typeof config.taskId === "string" && config.taskId.trim() !== "";
        const hasProject = typeof config.projectId === "string" && config.projectId.trim() !== "";
        if (hasTask === hasProject) {
          context.addIssue({
            code: "custom",
            path: ["taskId"],
            message: "Comment getMany/create needs exactly one of taskId or projectId",
          });
        }
      }
      if (config.operation === "create" && !config.content?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["content"],
          message: "Comment create needs content",
        });
      }
    }
  });

export type TodoistConfig = z.output<typeof todoistConfig>;
