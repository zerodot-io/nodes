// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["document"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  document: ["create", "get", "insertText", "replaceAllText", "batchUpdate"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const AUTHENTICATION = ["oAuth2", "serviceAccount"] as const;
export const INSERT_MODES = ["index", "end"] as const;
export const SUGGESTIONS_VIEW_MODES = [
  "DEFAULT_FOR_CURRENT_ACCESS",
  "SUGGESTIONS_INLINE",
  "PREVIEW_SUGGESTIONS_ACCEPTED",
  "PREVIEW_WITHOUT_SUGGESTIONS",
] as const;

const onDocument = (...operations: string[]) => ({
  showWhen: { resource: ["document"], operation: operations },
});

export const docsConfig = z
  .object({
    authentication: z
      .enum(AUTHENTICATION)
      .default("oAuth2")
      .meta({
        title: "Authentication",
        labels: { oAuth2: "OAuth2", serviceAccount: "Service Account" },
        hints: {
          oAuth2: "Sign in with a Google account",
          serviceAccount: "Use the JSON key of a service account",
        },
      }),
    resource: z
      .enum(RESOURCES)
      .default("document")
      .meta({
        labels: { document: "Document" },
        hints: { document: "Create and edit Google Docs documents" },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("get")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          insertText: "Insert Text",
          replaceAllText: "Replace All Text",
          batchUpdate: "Batch Update",
        },
        hints: {
          create: "Create a new document",
          get: "Get a document and its content",
          insertText: "Insert text at an index or at the end of a segment",
          replaceAllText: "Replace all occurrences of text in a document",
          batchUpdate: "Run raw Google Docs batchUpdate requests",
        },
      }),
    documentId: z
      .string()
      .optional()
      .meta({
        ...onDocument("get", "insertText", "replaceAllText", "batchUpdate"),
        title: "Document",
        description: "The URL of the document, or its ID",
        requiredWhenShown: true,
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...onDocument("create"),
        title: "Title",
        description: "The title of the new document",
      }),
    includeTabsContent: z
      .boolean()
      .default(false)
      .meta({
        ...onDocument("get"),
        title: "Include Tabs Content",
        description: "Include the content of all tabs in the response",
      }),
    suggestionsViewMode: z
      .enum(SUGGESTIONS_VIEW_MODES)
      .default("DEFAULT_FOR_CURRENT_ACCESS")
      .meta({
        ...onDocument("get"),
        title: "Suggestions View Mode",
        labels: {
          DEFAULT_FOR_CURRENT_ACCESS: "Default for Current Access",
          SUGGESTIONS_INLINE: "Suggestions Inline",
          PREVIEW_SUGGESTIONS_ACCEPTED: "Preview Suggestions Accepted",
          PREVIEW_WITHOUT_SUGGESTIONS: "Preview Without Suggestions",
        },
        hints: {
          DEFAULT_FOR_CURRENT_ACCESS: "Show suggestions as the current access level allows",
          SUGGESTIONS_INLINE: "Show suggestions inline in the document",
          PREVIEW_SUGGESTIONS_ACCEPTED: "Preview the document with suggestions accepted",
          PREVIEW_WITHOUT_SUGGESTIONS: "Preview the document without suggestions",
        },
      }),
    text: z
      .string()
      .optional()
      .meta({
        ...onDocument("insertText"),
        title: "Text",
        description: "The text to insert",
        requiredWhenShown: true,
      }),
    insertMode: z
      .enum(INSERT_MODES)
      .default("end")
      .meta({
        ...onDocument("insertText"),
        title: "Insert At",
        labels: { index: "Index", end: "End of Segment" },
        hints: {
          index: "Insert at a specific UTF-16 index in the document",
          end: "Insert at the end of the selected segment",
        },
      }),
    index: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        showWhen: { resource: ["document"], operation: ["insertText"], insertMode: ["index"] },
        title: "Index",
        description: "The UTF-16 index where the text is inserted",
        requiredWhenShown: true,
      }),
    segmentId: z
      .string()
      .optional()
      .meta({
        ...onDocument("insertText"),
        title: "Segment ID",
        description: "The segment to edit. Empty: the document body",
      }),
    tabId: z
      .string()
      .optional()
      .meta({
        ...onDocument("insertText"),
        title: "Tab ID",
        description: "The tab to edit. Empty: the first tab",
      }),
    searchText: z
      .string()
      .optional()
      .meta({
        ...onDocument("replaceAllText"),
        title: "Search Text",
        description: "The text to find",
        requiredWhenShown: true,
      }),
    replaceText: z
      .string()
      .default("")
      .meta({
        ...onDocument("replaceAllText"),
        title: "Replace Text",
        description: "The text to replace each match with",
      }),
    matchCase: z
      .boolean()
      .default(false)
      .meta({
        ...onDocument("replaceAllText"),
        title: "Match Case",
        description: "Only match text with the same capitalization",
      }),
    requests: z
      .array(z.unknown())
      .optional()
      .meta({
        ...onDocument("batchUpdate"),
        title: "Requests",
        description: "Raw Google Docs batchUpdate request objects",
        requiredWhenShown: true,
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
    if (config.operation === "batchUpdate") {
      if (!Array.isArray(config.requests) || config.requests.length === 0) {
        context.addIssue({
          code: "custom",
          path: ["requests"],
          message: '"requests" needs at least one request object',
        });
      }
    }
  });

export type DocsConfig = z.output<typeof docsConfig>;
