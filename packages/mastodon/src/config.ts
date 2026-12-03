// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["status", "timeline", "account", "search"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  status: ["create", "get", "delete", "favourite", "boost", "unboost"],
  timeline: ["home", "public"],
  account: ["verify", "get", "search"],
  search: ["query"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const VISIBILITIES = ["public", "unlisted", "private", "direct"] as const;
export const SEARCH_TYPES = ["accounts", "hashtags", "statuses"] as const;

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

export const mastodonConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("status")
      .meta({
        labels: {
          status: "Status",
          timeline: "Timeline",
          account: "Account",
          search: "Search",
        },
        hints: {
          status: "Post, read, and interact with statuses",
          timeline: "Read home and public timelines",
          account: "Read and search accounts",
          search: "Search accounts, hashtags, and statuses",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create a status",
          get: "Get a status",
          delete: "Delete a status",
          favourite: "Favourite a status",
          boost: "Boost a status",
          unboost: "Unboost a status",
          home: "Get home timeline",
          public: "Get public timeline",
          verify: "Get current account",
          search: "Search accounts",
          query: "Search",
        },
      }),

    statusId: z
      .string()
      .optional()
      .meta({
        ...on({ status: ["get", "delete", "favourite", "boost", "unboost"] }),
        title: "Status ID",
        requiredWhenShown: true,
      }),
    accountId: z
      .string()
      .optional()
      .meta({
        ...on({ account: ["get"] }),
        title: "Account ID",
        requiredWhenShown: true,
      }),

    text: z
      .string()
      .optional()
      .meta({
        ...on({ status: ["create"] }),
        title: "Text",
        ui: "textarea",
        requiredWhenShown: true,
      }),
    visibility: z
      .enum(VISIBILITIES)
      .default("public")
      .meta({
        ...on({ status: ["create"] }),
        labels: {
          public: "Public",
          unlisted: "Unlisted",
          private: "Followers only",
          direct: "Direct",
        },
      }),
    spoilerText: z
      .string()
      .optional()
      .meta({
        ...on({ status: ["create"] }),
        title: "Spoiler Text",
        description: "Content warning text. When set, the status is hidden behind a warning",
      }),
    inReplyToId: z
      .string()
      .optional()
      .meta({
        ...on({ status: ["create"] }),
        title: "In Reply To ID",
        description: "The ID of the status to reply to",
      }),
    language: z
      .string()
      .optional()
      .meta({
        ...on({ status: ["create"] }),
        description: "ISO 639 language code, such as en",
      }),
    sensitive: z
      .boolean()
      .default(false)
      .meta({
        ...on({ status: ["create"] }),
        description: "Mark media in the status as sensitive",
      }),

    q: z
      .string()
      .optional()
      .meta({
        ...on({ account: ["search"], search: ["query"] }),
        title: "Query",
        requiredWhenShown: true,
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(40)
      .default(20)
      .meta({
        ...on({ timeline: ["home", "public"], account: ["search"], search: ["query"] }),
        description: "Maximum number of results to return",
      }),
    local: z
      .boolean()
      .default(false)
      .meta({
        ...on({ timeline: ["public"] }),
        description: "Show only statuses from the local instance",
      }),
    onlyMedia: z
      .boolean()
      .default(false)
      .meta({
        ...on({ timeline: ["public"] }),
        title: "Only Media",
        description: "Show only statuses with media attached",
      }),
    resolve: z
      .boolean()
      .default(false)
      .meta({
        ...on({ account: ["search"], search: ["query"] }),
        description: "Resolve a remote account when searching by webfinger or URL",
      }),
    type: z
      .enum(SEARCH_TYPES)
      .optional()
      .meta({
        ...on({ search: ["query"] }),
        labels: {
          accounts: "Accounts",
          hashtags: "Hashtags",
          statuses: "Statuses",
        },
        description: "Limit the search to one type. Empty searches all types",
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

export type MastodonConfig = z.output<typeof mastodonConfig>;
