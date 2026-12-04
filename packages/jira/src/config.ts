// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the Jira Cloud REST API v3.

export const RESOURCES = ["issue", "issueComment", "project", "user", "myself"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  issue: ["get", "create", "update", "assign", "getTransitions", "transition", "search"],
  issueComment: ["add", "getAll"],
  project: ["get", "getAll"],
  user: ["search", "getCurrent"],
  myself: ["get"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const AUTHENTICATION = ["apiToken", "oAuth2"] as const;

const on = (resource: Resource, ...operations: string[]) => ({
  showWhen: { resource: [resource], operation: operations },
});

const issueSearch = on("issue", "search");

export const jiraConfig = z
  .object({
    authentication: z
      .enum(AUTHENTICATION)
      .default("apiToken")
      .meta({
        title: "Authentication",
        labels: { apiToken: "API Token", oAuth2: "OAuth2" },
        hints: {
          apiToken: "Email and API token for Jira Cloud",
          oAuth2: "Sign in with an Atlassian account",
        },
      }),
    resource: z
      .enum(RESOURCES)
      .default("issue")
      .meta({
        labels: {
          issue: "Issue",
          issueComment: "Issue Comment",
          project: "Project",
          user: "User",
          myself: "Myself",
        },
        hints: {
          issue: "Create, get, update, assign, transition, or search issues",
          issueComment: "Add or list comments on an issue",
          project: "Get one project or list projects",
          user: "Search users or get the current user",
          myself: "Get the current user",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("get")
      .meta({
        labels: {
          get: "Get",
          create: "Create",
          update: "Update",
          assign: "Assign",
          getTransitions: "Get Transitions",
          transition: "Transition",
          search: "Search",
          add: "Add",
          getAll: "Get Many",
          getCurrent: "Get Current",
        },
        hints: {
          get: "Get one item",
          create: "Create a new item",
          update: "Change an existing item",
          assign: "Assign an issue to a user",
          getTransitions: "Get available transitions for an issue",
          transition: "Move an issue to another status",
          search: "Search with JQL",
          add: "Add a comment",
          getAll: "Get many items",
          getCurrent: "Get the current user",
        },
      }),

    issueIdOrKey: z
      .string()
      .optional()
      .meta({
        showWhen: {
          resource: ["issue", "issueComment"],
          operation: ["get", "update", "assign", "getTransitions", "transition", "add", "getAll"],
        },
        title: "Issue ID or Key",
        description: "The issue ID or key, for example PROJ-123",
        requiredWhenShown: true,
      }),
    projectIdOrKey: z
      .string()
      .optional()
      .meta({
        ...on("project", "get"),
        title: "Project ID or Key",
        description: "The project ID or key, for example PROJ",
        requiredWhenShown: true,
      }),
    projectKey: z
      .string()
      .optional()
      .meta({
        ...on("issue", "create"),
        title: "Project Key",
        description: "The project key, for example PROJ",
      }),
    issueTypeId: z
      .string()
      .optional()
      .meta({
        ...on("issue", "create"),
        title: "Issue Type ID",
        description: "The issue type ID. Use this or Issue Type Name",
      }),
    issueTypeName: z
      .string()
      .optional()
      .meta({
        ...on("issue", "create"),
        title: "Issue Type Name",
        description: "The issue type name, for example Bug. Use this or Issue Type ID",
      }),
    summary: z
      .string()
      .optional()
      .meta({
        ...on("issue", "create", "update"),
        requiredWhen: { operation: ["create"] },
      }),
    description: z
      .string()
      .optional()
      .meta({
        ...on("issue", "create", "update"),
        description: "Plain text is converted to Jira ADF automatically",
        ui: "code",
      }),
    assigneeAccountId: z
      .string()
      .optional()
      .meta({
        ...on("issue", "create", "update", "assign"),
        title: "Assignee Account ID",
        description:
          "The Atlassian account ID of the assignee. Use empty string with Assign to unassign.",
      }),
    labels: z
      .string()
      .optional()
      .meta({
        ...on("issue", "create", "update"),
        description: "Names with commas between",
      }),
    priorityName: z
      .string()
      .optional()
      .meta({
        ...on("issue", "create", "update"),
        title: "Priority Name",
        description: "The priority name, for example High",
      }),
    dueDate: z
      .string()
      .optional()
      .meta({
        ...on("issue", "create", "update"),
        title: "Due Date",
        description: "The due date in YYYY-MM-DD format",
      }),

    jql: z
      .string()
      .optional()
      .meta({
        ...issueSearch,
        title: "JQL",
        description: "A JQL query, for example project = PROJ ORDER BY created DESC",
        requiredWhenShown: true,
      }),
    fields: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["issue"], operation: ["get", "search"] },
        description: "Field names or IDs with commas between",
      }),
    expand: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["issue", "issueComment"], operation: ["get", "search", "getAll"] },
        description: "Values to expand, with commas between",
      }),

    transitionId: z
      .string()
      .optional()
      .meta({
        ...on("issue", "transition"),
        title: "Transition ID",
        description: "The transition ID. Use Get Transitions to find it",
        requiredWhenShown: true,
      }),

    commentBody: z
      .string()
      .optional()
      .meta({
        ...on("issueComment", "add"),
        title: "Comment Body",
        description: "Plain text is converted to Jira ADF automatically",
        ui: "code",
        requiredWhenShown: true,
      }),
    commentId: z
      .string()
      .optional()
      .meta({
        ...on("issueComment", "getAll"),
        title: "Comment ID",
        description: "Reserved for future use",
      }),

    accountId: z
      .string()
      .optional()
      .meta({
        ...on("user", "search"),
        title: "Account ID",
        description: "Optional Atlassian account ID",
      }),
    query: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["project", "user"], operation: ["getAll", "search"] },
        description: "Search text",
      }),
    orderBy: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["project", "issueComment"], operation: ["getAll"] },
        title: "Order By",
        description: "Sort order accepted by Jira",
      }),

    maxResults: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .meta({
        showWhen: {
          resource: ["project", "issueComment", "issue"],
          operation: ["getAll", "search"],
        },
        title: "Max Results",
        description: "Maximum results per page",
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        showWhen: {
          resource: ["project", "issueComment", "issue"],
          operation: ["getAll", "search"],
        },
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(50)
      .meta({
        showWhen: {
          resource: ["project", "issueComment", "issue"],
          operation: ["getAll", "search"],
          returnAll: [false],
        },
      }),
    startAt: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        showWhen: { resource: ["project", "issueComment"], operation: ["getAll"] },
        title: "Start At",
        description: "Index of the first item to return",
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

    if (config.resource === "issue" && config.operation === "create") {
      if (!config.projectKey && !config.issueIdOrKey) {
        // projectKey is the normal field; don't be over-strict, but require projectKey
      }
      if (!config.projectKey) {
        context.addIssue({
          code: "custom",
          path: ["projectKey"],
          message: '"projectKey" is needed to create an issue',
        });
      }
      if (!config.issueTypeId && !config.issueTypeName) {
        context.addIssue({
          code: "custom",
          path: ["issueTypeId"],
          message: '"issueTypeId" or "issueTypeName" is needed to create an issue',
        });
      }
    }

    if (
      config.resource === "issue" &&
      config.operation === "assign" &&
      config.assigneeAccountId === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["assigneeAccountId"],
        message: '"assigneeAccountId" is needed to assign an issue (use empty string to unassign)',
      });
    }
  });

export type JiraConfig = z.output<typeof jiraConfig>;
