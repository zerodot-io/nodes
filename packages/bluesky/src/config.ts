// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["post", "profile", "search", "timeline"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  post: ["create", "get", "delete", "list"],
  profile: ["get"],
  search: ["posts"],
  timeline: ["get"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const blueskyConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("post")
      .meta({
        labels: {
          post: "Post",
          profile: "Profile",
          search: "Search",
          timeline: "Timeline",
        },
        hints: {
          post: "Create, read, delete, and list posts",
          profile: "Read a profile",
          search: "Search posts",
          timeline: "Read the timeline of the signed-in account",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create a post",
          get: "Get a post / Get a profile / Get timeline",
          delete: "Delete a post",
          list: "List posts by author",
          posts: "Search posts",
        },
        hints: {
          create: "Create a new post",
          get: "Get one item or the timeline",
          delete: "Delete a post",
          list: "List posts by an author",
          posts: "Search posts by text",
        },
      }),

    text: z
      .string()
      .optional()
      .meta({
        ui: "textarea",
        ...on("post", "create"),
        title: "Text",
        description: "The post text",
        requiredWhenShown: true,
      }),
    replyToUri: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        title: "Reply To URI",
        description: "AT URI of the post to reply to",
        placeholder: "at://did:plc:.../app.bsky.feed.post/...",
      }),
    replyToCid: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        title: "Reply To CID",
        description: "CID of the post to reply to",
      }),
    replyRootUri: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        title: "Reply Root URI",
        description: "AT URI of the thread root. Defaults to the replied post",
      }),
    replyRootCid: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        title: "Reply Root CID",
        description: "CID of the thread root. Defaults to the replied post",
      }),

    uri: z
      .string()
      .optional()
      .meta({
        ...on("post", "get", "delete"),
        title: "Post URI",
        description: "AT URI of the post (at://did/collection/rkey)",
        placeholder: "at://did:plc:.../app.bsky.feed.post/...",
        requiredWhenShown: true,
      }),
    actor: z
      .string()
      .optional()
      .meta({
        showWhen: {
          resource: ["post", "profile"],
          operation: ["list", "get"],
        },
        title: "Actor",
        description: "Handle or DID of the account",
        placeholder: "alice.bsky.social",
        requiredWhen: [
          { resource: ["post"], operation: ["list"] },
          { resource: ["profile"], operation: ["get"] },
        ],
      }),
    q: z
      .string()
      .optional()
      .meta({
        ...on("search", "posts"),
        title: "Query",
        description: "Search text",
        requiredWhenShown: true,
      }),

    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .default(25)
      .meta({
        showWhen: {
          resource: ["post", "search", "timeline"],
          operation: ["list", "posts", "get"],
        },
        title: "Limit",
        description: "Maximum number of items to return",
      }),
    cursor: z
      .string()
      .optional()
      .meta({
        showWhen: {
          resource: ["post", "search", "timeline"],
          operation: ["list", "posts", "get"],
        },
        title: "Cursor",
        description: "Pagination cursor from a previous response",
      }),
    langs: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        title: "Languages",
        description: "Comma-separated language tags, for example en,pt",
        placeholder: "en",
      }),
    timeoutMs: z.number().int().min(1).max(300_000).default(30_000).meta({
      title: "Timeout (ms)",
    }),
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

    const replyUri = config.replyToUri?.trim();
    const replyCid = config.replyToCid?.trim();
    if ((replyUri && !replyCid) || (!replyUri && replyCid)) {
      context.addIssue({
        code: "custom",
        path: ["replyToCid"],
        message: "replyToUri and replyToCid must be set together",
      });
    }
    const rootUri = config.replyRootUri?.trim();
    const rootCid = config.replyRootCid?.trim();
    if ((rootUri && !rootCid) || (!rootUri && rootCid)) {
      context.addIssue({
        code: "custom",
        path: ["replyRootCid"],
        message: "replyRootUri and replyRootCid must be set together",
      });
    }
    if ((rootUri || rootCid) && !(replyUri && replyCid)) {
      context.addIssue({
        code: "custom",
        path: ["replyToUri"],
        message: "replyToUri and replyToCid are required when setting a reply root",
      });
    }
  });

export type BlueskyConfig = z.output<typeof blueskyConfig>;
