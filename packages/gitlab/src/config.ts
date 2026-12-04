// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["issue", "mergeRequest", "project", "branch"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  issue: ["create", "get", "list", "update", "createNote"],
  mergeRequest: ["create", "get", "list", "update", "createNote"],
  project: ["get", "list"],
  branch: ["create", "get", "list", "delete"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const on = (resource: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resource) ? resource : [resource],
    operation: operations,
  },
});

export const gitlabConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("issue")
      .meta({
        labels: {
          issue: "Issue",
          mergeRequest: "Merge Request",
          project: "Project",
          branch: "Branch",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          list: "List",
          update: "Update",
          createNote: "Create Note",
          delete: "Delete",
        },
      }),
    projectId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          {
            resource: ["issue", "mergeRequest", "branch"],
            operation: ["create", "get", "list", "update", "createNote", "delete"],
          },
          { resource: ["project"], operation: ["get"] },
        ],
        title: "Project ID",
        description: "The project ID or URL-encoded path, such as 123 or group%2Fproject",
        requiredWhenShown: true,
      }),
    iid: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on(["issue", "mergeRequest"], "get", "update", "createNote"),
        title: "IID",
        description: "The internal ID of the issue or merge request",
        requiredWhenShown: true,
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on(["issue", "mergeRequest"], "create", "update"),
        title: "Title",
        requiredWhen: { operation: ["create"] },
      }),
    description: z
      .string()
      .optional()
      .meta({
        ...on(["issue", "mergeRequest"], "create", "update"),
        ui: "textarea",
        title: "Description",
      }),
    body: z
      .string()
      .optional()
      .meta({
        ...on(["issue", "mergeRequest"], "createNote"),
        ui: "textarea",
        title: "Body",
        description: "The note body",
        requiredWhenShown: true,
      }),
    state: z
      .string()
      .optional()
      .meta({
        ...on(["issue", "mergeRequest"], "list", "update"),
        title: "State",
        description:
          "List: opened, closed, or all (merge requests also merged). Update: closed or opened",
      }),
    labels: z
      .string()
      .optional()
      .meta({
        ...on(["issue", "mergeRequest"], "create", "update", "list"),
        title: "Labels",
        description: "Comma-separated label names",
      }),
    sourceBranch: z
      .string()
      .optional()
      .meta({
        ...on("mergeRequest", "create"),
        title: "Source Branch",
        requiredWhenShown: true,
      }),
    targetBranch: z
      .string()
      .optional()
      .meta({
        ...on("mergeRequest", "create"),
        title: "Target Branch",
        requiredWhenShown: true,
      }),
    branch: z
      .string()
      .optional()
      .meta({
        ...on("branch", "create", "get", "delete"),
        title: "Branch",
        description: "Branch name",
        requiredWhenShown: true,
      }),
    ref: z
      .string()
      .optional()
      .meta({
        ...on("branch", "create"),
        title: "Ref",
        description: "Branch name or commit SHA to create the branch from",
        requiredWhenShown: true,
      }),
    search: z
      .string()
      .optional()
      .meta({
        ...on("project", "list"),
        title: "Search",
        description: "Search projects by name",
      }),
    owned: z
      .boolean()
      .optional()
      .meta({
        ...on("project", "list"),
        title: "Owned",
        description: "Limit to projects owned by the authenticated user",
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...on(["issue", "mergeRequest", "project", "branch"], "list"),
        title: "Return All",
        description: "Return all results by following pagination",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(50)
      .meta({
        ...on(["issue", "mergeRequest", "project", "branch"], "list"),
        title: "Limit",
        description: "Maximum number of results when Return All is off",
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

export type GitLabConfig = z.output<typeof gitlabConfig>;
