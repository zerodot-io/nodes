// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["issue", "repository"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  issue: ["create", "get", "list"],
  repository: ["create", "get", "list"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const REPO_SCOPES = ["authenticated", "user", "org"] as const;

export const giteaConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("issue")
      .meta({
        labels: {
          issue: "Issue",
          repository: "Repository",
        },
        hints: {
          issue: "Create, get, or list issues in a repository",
          repository: "Create, get, or list repositories",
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
        },
        hints: {
          create: "Create a new item",
          get: "Get one item",
          list: "List items",
        },
      }),
    owner: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["issue"], operation: ["create", "get", "list"] },
          { resource: ["repository"], operation: ["get", "create", "list"] },
        ],
        title: "Owner",
        description:
          "Repository owner or organization name. For repository create, leave empty to create in the authenticated user's account. For repository list, required when scope is user or organization",
      }),
    repo: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["issue"], operation: ["create", "get", "list"] },
          { resource: ["repository"], operation: ["get"] },
        ],
        title: "Repository",
        description: "The repository name",
        requiredWhenShown: true,
      }),
    repoName: z
      .string()
      .optional()
      .meta({
        ...on("repository", "create"),
        title: "Repository Name",
        description: "Name of the repository to create",
        requiredWhenShown: true,
      }),
    repoScope: z
      .enum(REPO_SCOPES)
      .default("authenticated")
      .meta({
        ...on("repository", "list"),
        title: "Scope",
        description: "Which repositories to list",
        labels: {
          authenticated: "Authenticated User",
          user: "User",
          org: "Organization",
        },
        hints: {
          authenticated: "Repositories owned by the authenticated user",
          user: "Repositories owned by a specific user",
          org: "Repositories owned by an organization",
        },
      }),
    issueIndex: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on("issue", "get"),
        title: "Issue Index",
        description: "The issue index number in the repository",
        requiredWhenShown: true,
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on("issue", "create"),
        title: "Title",
        description: "The issue title",
        requiredWhenShown: true,
      }),
    body: z
      .string()
      .optional()
      .meta({
        ...on("issue", "create"),
        ui: "textarea",
        title: "Body",
        description: "The issue body",
      }),
    state: z
      .enum(["open", "closed", "all"])
      .default("open")
      .meta({
        ...on("issue", "list"),
        title: "State",
        description: "Filter issues by state",
        labels: {
          open: "Open",
          closed: "Closed",
          all: "All",
        },
      }),
    description: z
      .string()
      .optional()
      .meta({
        ...on("repository", "create"),
        ui: "textarea",
        title: "Description",
        description: "Repository description",
      }),
    private: z
      .boolean()
      .default(false)
      .meta({
        ...on("repository", "create"),
        title: "Private",
        description: "Create the repository as private",
      }),
    page: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on(["issue", "repository"], "list"),
        title: "Page",
        description: "Page number of results to return, starting at 1",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .meta({
        ...on(["issue", "repository"], "list"),
        title: "Limit",
        description: "Page size of results",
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

    const needsOwnerRepo =
      (config.resource === "issue" && ["create", "get", "list"].includes(config.operation)) ||
      (config.resource === "repository" && config.operation === "get");
    if (needsOwnerRepo && !config.owner?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["owner"],
        message: `"${config.resource}.${config.operation}" needs an owner`,
      });
    }
    if (needsOwnerRepo && !config.repo?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["repo"],
        message: `"${config.resource}.${config.operation}" needs a repository`,
      });
    }

    if (config.resource === "repository" && config.operation === "list") {
      if (config.repoScope !== "authenticated" && !config.owner?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["owner"],
          message: `Repository list for "${config.repoScope}" needs an owner`,
        });
      }
    }

    if (config.resource === "repository" && config.operation === "create") {
      if (!config.repoName?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["repoName"],
          message: "Repository create needs a repository name",
        });
      }
    }

    if (config.resource === "issue" && config.operation === "get") {
      if (config.issueIndex === undefined) {
        context.addIssue({
          code: "custom",
          path: ["issueIndex"],
          message: "Issue get needs an issue index",
        });
      }
    }

    if (config.resource === "issue" && config.operation === "create") {
      if (!config.title?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["title"],
          message: "Issue create needs a title",
        });
      }
    }
  });

export type GiteaConfig = z.output<typeof giteaConfig>;
