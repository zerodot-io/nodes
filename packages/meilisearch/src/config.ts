// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["documents", "indexes", "tasks"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  documents: [
    "search",
    "addOrReplaceDocuments",
    "addOrUpdateDocuments",
    "getDocument",
    "deleteDocument",
  ],
  indexes: ["createIndex"],
  tasks: ["getTask"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

const filterSchema = z.union([z.string(), z.array(z.union([z.string(), z.array(z.string())]))]);
const sortSchema = z.union([z.string(), z.array(z.string())]);

export const meilisearchConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("documents")
      .meta({
        labels: {
          documents: "Documents",
          indexes: "Indexes",
          tasks: "Tasks",
        },
        hints: {
          documents: "Search and manage documents in an index",
          indexes: "Create and manage indexes",
          tasks: "Get the status of asynchronous tasks",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("search")
      .meta({
        labels: {
          search: "Search",
          addOrReplaceDocuments: "Add or Replace Documents",
          addOrUpdateDocuments: "Add or Update Documents",
          getDocument: "Get Document",
          deleteDocument: "Delete Document",
          createIndex: "Create Index",
          getTask: "Get Task",
        },
        hints: {
          search: "Search documents in an index",
          addOrReplaceDocuments: "Add documents or replace them if they exist",
          addOrUpdateDocuments: "Add documents or update them if they exist",
          getDocument: "Get one document by ID",
          deleteDocument: "Delete one document by ID",
          createIndex: "Create an index",
          getTask: "Get the status of an asynchronous task",
        },
      }),
    indexUid: z
      .string()
      .min(1)
      .optional()
      .meta({
        ...on(
          "documents",
          "search",
          "addOrReplaceDocuments",
          "addOrUpdateDocuments",
          "getDocument",
          "deleteDocument",
        ),
        title: "Index UID",
        description: "The unique identifier of the index",
      }),
    q: z
      .string()
      .optional()
      .meta({
        ...on("documents", "search"),
        title: "Query",
        description: "The search query",
      }),
    limit: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("documents", "search"),
        title: "Limit",
        description: "Maximum number of results to return",
      }),
    offset: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("documents", "search"),
        title: "Offset",
        description: "Number of results to skip",
      }),
    filter: filterSchema.optional().meta({
      ...on("documents", "search"),
      title: "Filter",
      description: "Filter expression or array of filter expressions",
    }),
    sort: sortSchema.optional().meta({
      ...on("documents", "search"),
      title: "Sort",
      description: "Sort attribute(s), for example price:asc",
    }),
    documents: z
      .array(z.record(z.string(), z.unknown()))
      .min(1)
      .optional()
      .meta({
        ...on("documents", "addOrReplaceDocuments", "addOrUpdateDocuments"),
        title: "Documents",
        description: "Array of documents to add or update",
      }),
    primaryKey: z
      .string()
      .min(1)
      .optional()
      .meta({
        ...on(
          ["documents", "indexes"],
          "addOrReplaceDocuments",
          "addOrUpdateDocuments",
          "createIndex",
        ),
        title: "Primary Key",
        description: "Primary key field name",
      }),
    documentId: z
      .union([z.string().min(1), z.number().int()])
      .optional()
      .meta({
        ...on("documents", "getDocument", "deleteDocument"),
        title: "Document ID",
        description: "The document identifier",
      }),
    uid: z
      .string()
      .min(1)
      .optional()
      .meta({
        ...on("indexes", "createIndex"),
        title: "Index UID",
        description: "The unique identifier for the new index",
      }),
    taskUid: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("tasks", "getTask"),
        title: "Task UID",
        description: "The task identifier",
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

    const needsIndexUid =
      config.resource === "documents" &&
      [
        "search",
        "addOrReplaceDocuments",
        "addOrUpdateDocuments",
        "getDocument",
        "deleteDocument",
      ].includes(config.operation);
    if (needsIndexUid && !config.indexUid) {
      context.addIssue({
        code: "custom",
        path: ["indexUid"],
        message: '"indexUid" is required for this operation',
      });
    }

    if (
      config.resource === "documents" &&
      ["addOrReplaceDocuments", "addOrUpdateDocuments"].includes(config.operation) &&
      !config.documents
    ) {
      context.addIssue({
        code: "custom",
        path: ["documents"],
        message: '"documents" is required for this operation',
      });
    }

    if (
      config.resource === "documents" &&
      ["getDocument", "deleteDocument"].includes(config.operation) &&
      config.documentId === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["documentId"],
        message: '"documentId" is required for this operation',
      });
    }

    if (config.resource === "indexes" && config.operation === "createIndex" && !config.uid) {
      context.addIssue({
        code: "custom",
        path: ["uid"],
        message: '"uid" is required for this operation',
      });
    }

    if (
      config.resource === "tasks" &&
      config.operation === "getTask" &&
      config.taskUid === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["taskUid"],
        message: '"taskUid" is required for this operation',
      });
    }
  });

export type MeilisearchConfig = z.output<typeof meilisearchConfig>;
