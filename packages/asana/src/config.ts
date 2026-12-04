// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["task", "project", "workspace", "user"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  task: ["create", "get", "update", "getMany"],
  project: ["create", "get", "update", "getMany"],
  workspace: ["getMany"],
  user: ["get", "getMany"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const AUTHENTICATION = ["pat", "oAuth2"] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

const LIST_SHOW = { resource: ["task", "project", "workspace", "user"], operation: ["getMany"] };

export const asanaConfig = z
  .object({
    authentication: z
      .enum(AUTHENTICATION)
      .default("pat")
      .meta({
        title: "Authentication",
        labels: { pat: "Personal Access Token", oAuth2: "OAuth2" },
        hints: {
          pat: "A personal access token from Asana",
          oAuth2: "Sign in with an Asana account",
        },
      }),
    resource: z
      .enum(RESOURCES)
      .default("task")
      .meta({
        labels: {
          task: "Task",
          project: "Project",
          workspace: "Workspace",
          user: "User",
        },
        hints: {
          task: "Create, get, update, or list tasks",
          project: "Create, get, update, or list projects",
          workspace: "List workspaces",
          user: "Get one user or list users",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("get")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          update: "Update",
          getMany: "Get Many",
        },
        hints: {
          create: "Create a new item",
          get: "Get one item by ID",
          update: "Change an existing item",
          getMany: "Get many items",
        },
      }),
    workspace: z
      .string()
      .optional()
      .meta({
        showWhen: {
          resource: ["task", "project", "user"],
          operation: ["create", "getMany"],
        },
        title: "Workspace",
        description:
          "The workspace GID. Required for task create, project create, and project list. For task list, provide a workspace with an assignee, or use a project ID instead",
      }),
    taskId: z
      .string()
      .optional()
      .meta({
        ...on("task", "get", "update"),
        title: "Task ID",
        description: "The task GID",
        requiredWhenShown: true,
      }),
    projectId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["task"], operation: ["getMany"] },
          { resource: ["project"], operation: ["get", "update"] },
        ],
        title: "Project ID",
        description:
          "For a project: the project GID. For task list: return tasks in this project. If set, Assignee is ignored",
      }),
    userId: z
      .string()
      .optional()
      .meta({
        ...on("user", "get"),
        title: "User ID",
        description: 'The user GID, or "me"',
        requiredWhenShown: true,
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on(["task", "project"], "create", "update"),
        title: "Name",
        description: "The name of the task or project",
      }),
    notes: z
      .string()
      .optional()
      .meta({
        ...on(["task", "project"], "create", "update"),
        ui: "textarea",
        title: "Notes",
        description: "Plain text notes or description",
      }),
    assignee: z
      .string()
      .optional()
      .meta({
        showWhen: {
          resource: ["task"],
          operation: ["create", "update", "getMany"],
        },
        title: "Assignee",
        description:
          'The user GID to assign, or "me". For task list, use with a workspace. Ignored when Project ID is set',
      }),
    completed: z
      .boolean()
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Completed",
        description: "Whether the task is completed",
      }),
    dueOn: z
      .string()
      .optional()
      .meta({
        ...on(["task", "project"], "create", "update"),
        title: "Due On",
        description: "Due date as YYYY-MM-DD",
      }),
    dueAt: z
      .string()
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Due At",
        description: "Due date and time as an ISO 8601 timestamp",
      }),
    startOn: z
      .string()
      .optional()
      .meta({
        ...on("project", "create", "update"),
        title: "Start On",
        description: "Start date as YYYY-MM-DD",
      }),
    projectIds: z
      .string()
      .optional()
      .meta({
        ...on("task", "create", "update"),
        title: "Project IDs",
        description: "Project GIDs with commas between",
      }),
    color: z
      .string()
      .optional()
      .meta({
        ...on("project", "create", "update"),
        title: "Color",
        description: "Project color, for example dark-green or light-blue",
      }),
    archived: z
      .boolean()
      .optional()
      .meta({
        showWhen: {
          resource: ["project"],
          operation: ["create", "update", "getMany"],
        },
        title: "Archived",
        description:
          "Whether the project is archived. For project list, filters by archived status",
      }),
    privacySetting: z
      .string()
      .optional()
      .meta({
        ...on("project", "create", "update"),
        title: "Privacy Setting",
        description: "Project privacy, for example public_to_workspace or private_to_team",
      }),
    returnAll: z.boolean().default(false).meta({ showWhen: LIST_SHOW }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .default(50)
      .meta({
        showWhen: { ...LIST_SHOW, returnAll: [false] },
        title: "Limit",
        description: "Maximum number of items to return",
      }),
    optFields: z.string().optional().meta({
      title: "Opt Fields",
      description: "Comma-separated fields to return, for example gid,name,notes",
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

    const op = `${config.resource}.${config.operation}`;
    const need = (value: string | undefined, path: string, message?: string) => {
      if (!value?.trim()) {
        context.addIssue({
          code: "custom",
          path: [path],
          message: message ?? `"${path}" is needed for ${op}`,
        });
      }
    };

    if (op === "task.create") need(config.workspace, "workspace");
    if (op === "task.create") need(config.name, "name");
    if (op === "task.get" || op === "task.update") need(config.taskId, "taskId");
    if (op === "task.getMany") {
      const hasProject = !!config.projectId?.trim();
      const hasAssigneeWorkspace = !!config.assignee?.trim() && !!config.workspace?.trim();
      if (!hasProject && !hasAssigneeWorkspace) {
        context.addIssue({
          code: "custom",
          path: ["projectId"],
          message: "Task list needs a project ID, or an assignee and a workspace",
        });
      }
    }

    if (op === "project.create") need(config.workspace, "workspace");
    if (op === "project.create") need(config.name, "name");
    if (op === "project.get" || op === "project.update") need(config.projectId, "projectId");
    if (op === "project.getMany") need(config.workspace, "workspace");

    if (op === "user.get") need(config.userId, "userId");
  });

export type AsanaConfig = z.output<typeof asanaConfig>;
