// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["user", "publication", "post"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  user: ["getMe"],
  publication: ["list", "getContributors"],
  post: ["create"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const CONTENT_FORMATS = ["html", "markdown"] as const;
const PUBLISH_STATUSES = ["public", "draft", "unlisted"] as const;
const LICENSES = [
  "all-rights-reserved",
  "cc-40-by",
  "cc-40-by-sa",
  "cc-40-by-nd",
  "cc-40-by-nc",
  "cc-40-by-nc-nd",
  "cc-40-by-nc-sa",
  "cc-40-zero",
  "public-domain",
] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const mediumConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("user")
      .meta({
        labels: {
          user: "User",
          publication: "Publication",
          post: "Post",
        },
        hints: {
          user: "Get the authenticated user's details",
          publication: "List publications or get contributors",
          post: "Create a post",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getMe")
      .meta({
        labels: {
          getMe: "Get Me",
          list: "List",
          getContributors: "Get Contributors",
          create: "Create",
        },
        hints: {
          getMe: "Get the authenticated user's details",
          list: "List publications for a user",
          getContributors: "Get contributors for a publication",
          create: "Create a post",
        },
      }),
    userId: z
      .string()
      .optional()
      .meta({
        ...on(["publication", "post"], "list", "create"),
        title: "User ID",
        description:
          "The Medium user ID. Required for listing publications. For creating a post, provide this or a publication ID",
      }),
    publicationId: z
      .string()
      .optional()
      .meta({
        ...on(["publication", "post"], "getContributors", "create"),
        title: "Publication ID",
        description:
          "The Medium publication ID. Required for contributors. For creating a post, provide this to publish under a publication instead of a user",
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        title: "Title",
        description:
          "The post title. Used for SEO and listings; include it in content too if you want it shown in the post",
        requiredWhenShown: true,
      }),
    contentFormat: z
      .enum(CONTENT_FORMATS)
      .default("markdown")
      .meta({
        ...on("post", "create"),
        title: "Content Format",
        description: "The format of the post content",
        labels: {
          html: "HTML",
          markdown: "Markdown",
        },
      }),
    content: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        ui: "textarea",
        title: "Content",
        description: "The post body in the selected format",
        requiredWhenShown: true,
      }),
    tags: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        title: "Tags",
        description: "Comma-separated tags. Medium uses the first three tags",
      }),
    canonicalUrl: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        title: "Canonical URL",
        description: "The original URL if this content was published elsewhere",
      }),
    publishStatus: z
      .enum(PUBLISH_STATUSES)
      .default("public")
      .meta({
        ...on("post", "create"),
        title: "Publish Status",
        description: "Whether the post is public, draft, or unlisted",
        labels: {
          public: "Public",
          draft: "Draft",
          unlisted: "Unlisted",
        },
      }),
    license: z
      .enum(LICENSES)
      .default("all-rights-reserved")
      .meta({
        ...on("post", "create"),
        title: "License",
        description: "The post license",
      }),
    notifyFollowers: z
      .boolean()
      .default(false)
      .meta({
        ...on("post", "create"),
        title: "Notify Followers",
        description: "Whether to notify followers when the post is published",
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
    if (
      config.resource === "publication" &&
      config.operation === "list" &&
      !config.userId?.trim()
    ) {
      context.addIssue({
        code: "custom",
        path: ["userId"],
        message: "Listing publications needs a user ID",
      });
    }
    if (
      config.resource === "publication" &&
      config.operation === "getContributors" &&
      !config.publicationId?.trim()
    ) {
      context.addIssue({
        code: "custom",
        path: ["publicationId"],
        message: "Getting contributors needs a publication ID",
      });
    }
    if (config.resource === "post" && config.operation === "create") {
      if (!config.title?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["title"],
          message: "Creating a post needs a title",
        });
      }
      if (!config.content?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["content"],
          message: "Creating a post needs content",
        });
      }
      if (!config.publicationId?.trim() && !config.userId?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["userId"],
          message: "Creating a post needs a user ID, or a publication ID",
        });
      }
    }
  });

export type MediumConfig = z.output<typeof mediumConfig>;
