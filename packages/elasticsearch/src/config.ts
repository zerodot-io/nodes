// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["document", "index"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  document: ["indexDocument", "get", "search", "update", "delete"],
  index: ["create"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const REFRESH_OPTIONS = ["true", "false", "wait_for"] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const elasticsearchConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("document")
      .meta({
        labels: {
          document: "Document",
          index: "Index",
        },
        hints: {
          document: "Index, get, search, update, or delete documents",
          index: "Create an index",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("search")
      .meta({
        labels: {
          indexDocument: "Index Document",
          get: "Get",
          search: "Search",
          update: "Update",
          delete: "Delete",
          create: "Create",
        },
        hints: {
          indexDocument: "Index a document",
          get: "Get a document by ID",
          search: "Search documents with a query",
          update: "Update a document by ID",
          delete: "Delete a document by ID",
          create: "Create an index",
        },
      }),
    index: z.string().default("").meta({
      title: "Index",
      description: "The Elasticsearch index name",
    }),
    documentId: z
      .string()
      .optional()
      .meta({
        ...on("document", "indexDocument", "get", "update", "delete"),
        title: "Document ID",
        description:
          "The document ID. Required for get, update, and delete; optional when indexing to let Elasticsearch generate an ID",
      }),
    document: z
      .string()
      .optional()
      .meta({
        ...on("document", "indexDocument"),
        ui: "textarea",
        title: "Document",
        description: "JSON document to index",
        requiredWhenShown: true,
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on("document", "search"),
        ui: "textarea",
        title: "Query",
        description: 'JSON search body, for example {"query":{"match_all":{}}}',
        requiredWhenShown: true,
      }),
    doc: z
      .string()
      .optional()
      .meta({
        ...on("document", "update"),
        ui: "textarea",
        title: "Doc",
        description: 'JSON fields to update, for example {"status":"published"}',
        requiredWhenShown: true,
      }),
    mappings: z
      .string()
      .optional()
      .meta({
        ...on("index", "create"),
        ui: "textarea",
        title: "Mappings",
        description: "Optional JSON mappings for the index",
      }),
    settings: z
      .string()
      .optional()
      .meta({
        ...on("index", "create"),
        ui: "textarea",
        title: "Settings",
        description: "Optional JSON settings for the index",
      }),
    refresh: z
      .enum(REFRESH_OPTIONS)
      .optional()
      .meta({
        ...on(["document", "index"], "indexDocument", "update", "delete", "create"),
        title: "Refresh",
        description: "Whether to refresh the affected shards after the operation",
        labels: {
          true: "True",
          false: "False",
          wait_for: "Wait for",
        },
      }),
    sourceIncludes: z
      .string()
      .optional()
      .meta({
        ...on("document", "get", "search"),
        title: "Source Includes",
        description: "Comma-separated source fields to include",
      }),
    sourceExcludes: z
      .string()
      .optional()
      .meta({
        ...on("document", "get", "search"),
        title: "Source Excludes",
        description: "Comma-separated source fields to exclude",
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
    if (!config.index?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["index"],
        message: `Elasticsearch ${op} needs "index"`,
      });
    }

    if (
      config.resource === "document" &&
      ["get", "update", "delete"].includes(config.operation) &&
      !config.documentId?.trim()
    ) {
      context.addIssue({
        code: "custom",
        path: ["documentId"],
        message: `Elasticsearch ${op} needs "documentId"`,
      });
    }

    if (op === "document.indexDocument" && !config.document?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["document"],
        message: `Elasticsearch ${op} needs "document"`,
      });
    }
    if (op === "document.search" && !config.query?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["query"],
        message: `Elasticsearch ${op} needs "query"`,
      });
    }
    if (op === "document.update" && !config.doc?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["doc"],
        message: `Elasticsearch ${op} needs "doc"`,
      });
    }
  });

export type ElasticsearchConfig = z.output<typeof elasticsearchConfig>;
