// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const OPERATIONS = ["execute"] as const;

export const graphqlConfig = z.object({
  operation: z.enum(OPERATIONS).default("execute").meta({
    labels: {
      execute: "Execute",
    },
    hints: {
      execute: "Execute a GraphQL query or mutation",
    },
  }),
  query: z.string().min(1).meta({
    ui: "textarea",
    title: "Query",
    description: "The GraphQL query or mutation to execute",
  }),
  variables: z
    .string()
    .optional()
    .meta({
      ui: "textarea",
      title: "Variables",
      description: "Optional JSON object with query variables",
    }),
  operationName: z
    .string()
    .optional()
    .meta({
      title: "Operation Name",
      description: "Optional operation name when the query contains multiple operations",
    }),
  timeoutMs: z.number().int().min(1).max(300_000).default(30_000),
});

export type GraphqlConfig = z.output<typeof graphqlConfig>;
