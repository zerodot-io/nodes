// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["project", "issue"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  project: ["list", "get"],
  issue: ["create", "get", "list"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const planeConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("issue")
      .meta({
        labels: {
          project: "Project",
          issue: "Issue",
        },
        hints: {
          project: "List and get projects",
          issue: "Create, get, and list work items",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          get: "Get",
          create: "Create",
        },
        hints: {
          list: "Get many items",
          get: "Get one item by ID",
          create: "Create an issue",
        },
      }),
    workspaceSlug: z
      .string()
      .optional()
      .meta({
        ...on(["project", "issue"], "list", "get", "create"),
        title: "Workspace Slug",
        description:
          "The workspace slug from your Plane URL, for example `my-team` in `https://app.plane.so/my-team/`",
        requiredWhenShown: true,
      }),
    projectId: z
      .string()
      .optional()
      .meta({
        ...on(["project", "issue"], "get", "create", "list"),
        title: "Project ID",
        description: "The project UUID. Required for project get and all issue operations",
      }),
    issueId: z
      .string()
      .optional()
      .meta({
        ...on("issue", "get"),
        title: "Issue ID",
        description: "The work item UUID or identifier, for example `PROJ-123`",
        requiredWhenShown: true,
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on("issue", "create"),
        title: "Name",
        description: "The work item title",
        requiredWhenShown: true,
      }),
    descriptionHtml: z
      .string()
      .optional()
      .meta({
        ...on("issue", "create"),
        ui: "textarea",
        title: "Description (HTML)",
        description: "The work item description as HTML",
      }),
    priority: z
      .enum(["urgent", "high", "medium", "low", "none"])
      .optional()
      .meta({
        ...on("issue", "create"),
        title: "Priority",
        description: "The work item priority",
      }),
    stateId: z
      .string()
      .optional()
      .meta({
        ...on("issue", "create"),
        title: "State ID",
        description: "The workflow state UUID for the work item",
      }),
    perPage: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .meta({
        ...on(["project", "issue"], "list"),
        title: "Per Page",
        description: "Number of results per page (maximum 200)",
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
    if (!config.workspaceSlug?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["workspaceSlug"],
        message: "Plane operations need a workspace slug",
      });
    }
    if (
      (config.resource === "project" && config.operation === "get") ||
      config.resource === "issue"
    ) {
      if (!config.projectId?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["projectId"],
          message: `Plane ${config.resource}.${config.operation} needs a project ID`,
        });
      }
    }
    if (config.resource === "issue" && config.operation === "get" && !config.issueId?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["issueId"],
        message: "Issue get needs an issue ID",
      });
    }
    if (config.resource === "issue" && config.operation === "create" && !config.name?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["name"],
        message: "Issue create needs a name",
      });
    }
  });

export type PlaneConfig = z.output<typeof planeConfig>;
