// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["organization", "project", "issue"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  organization: ["list", "get"],
  project: ["list", "get"],
  issue: ["list", "get", "update", "delete"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const on = (resource: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resource) ? resource : [resource],
    operation: operations,
  },
});

export const sentryConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("issue")
      .meta({
        labels: { organization: "Organization", project: "Project", issue: "Issue" },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          get: "Get",
          update: "Update",
          delete: "Delete",
        },
      }),
    organizationSlug: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["organization"], operation: ["get"] },
          { resource: ["project"], operation: ["list", "get"] },
          { resource: ["issue"], operation: ["list"] },
        ],
        title: "Organization Slug",
        description: "The organization slug",
        requiredWhenShown: true,
      }),
    projectSlug: z
      .string()
      .optional()
      .meta({
        ...on(["project", "issue"], "get", "list"),
        showWhen: [
          { resource: ["project"], operation: ["get"] },
          { resource: ["issue"], operation: ["list"] },
        ],
        title: "Project Slug",
        description: "The project slug",
        requiredWhenShown: true,
      }),
    issueId: z
      .string()
      .optional()
      .meta({
        ...on("issue", "get", "update", "delete"),
        title: "Issue ID",
        description: "The Sentry issue ID",
        requiredWhenShown: true,
      }),
    status: z
      .string()
      .optional()
      .meta({
        ...on("issue", "update"),
        title: "Status",
        description: 'Issue status, such as "resolved", "unresolved", or "ignored"',
      }),
    assignedTo: z
      .string()
      .optional()
      .meta({
        ...on("issue", "update"),
        title: "Assigned To",
        description: "User or team to assign, or empty/omit to leave unchanged",
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on("issue", "list"),
        title: "Query",
        description: "Sentry search query to filter issues",
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...on(["organization", "project", "issue"], "list"),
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
        ...on(["organization", "project", "issue"], "list"),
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

export type SentryConfig = z.output<typeof sentryConfig>;
