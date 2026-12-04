// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["asset"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  asset: ["upload", "get", "list", "destroy"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const RESOURCE_TYPES = ["image", "video", "raw", "auto"] as const;
const DELIVERY_TYPES = [
  "upload",
  "private",
  "authenticated",
  "fetch",
  "facebook",
  "twitter",
  "gravatar",
  "youtube",
  "vimeo",
] as const;

/** Show a field for these operations of this resource. */
const on = (resource: Resource, ...operations: string[]) => ({
  showWhen: { resource: [resource], operation: operations },
});

export const cloudinaryConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("asset")
      .meta({
        labels: { asset: "Asset" },
        hints: { asset: "Upload and manage Cloudinary assets" },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("upload")
      .meta({
        labels: {
          upload: "Upload",
          get: "Get",
          list: "List",
          destroy: "Destroy",
        },
        hints: {
          upload: "Upload a file from a URL or base64 data URI",
          get: "Get details for an asset by public ID",
          list: "List assets",
          destroy: "Delete an asset by public ID",
        },
      }),
    resourceType: z
      .enum(RESOURCE_TYPES)
      .default("image")
      .meta({
        ...on("asset", "upload", "get", "list", "destroy"),
        title: "Resource Type",
        description: "The Cloudinary resource type",
        labels: {
          image: "Image",
          video: "Video",
          raw: "Raw",
          auto: "Auto",
        },
        hints: {
          image: "Image assets",
          video: "Video assets",
          raw: "Raw files",
          auto: "Detect the resource type automatically on upload",
        },
      }),
    deliveryType: z
      .enum(DELIVERY_TYPES)
      .default("upload")
      .meta({
        ...on("asset", "upload", "get", "list", "destroy"),
        title: "Delivery Type",
        description: "The Cloudinary delivery type",
      }),
    file: z
      .string()
      .optional()
      .meta({
        ...on("asset", "upload"),
        title: "File",
        description: "A remote URL or base64 data URI to upload",
        placeholder: "https://example.com/image.png",
      }),
    fileUrl: z
      .string()
      .optional()
      .meta({
        ...on("asset", "upload"),
        title: "File URL",
        description: "Alternative to File: a remote URL to upload",
        placeholder: "https://example.com/image.png",
      }),
    fileBase64: z
      .string()
      .optional()
      .meta({
        ...on("asset", "upload"),
        title: "File Base64",
        description: "Alternative to File: a base64 data URI to upload",
        placeholder: "data:image/png;base64,...",
      }),
    publicId: z
      .string()
      .optional()
      .meta({
        ...on("asset", "upload", "get", "destroy"),
        title: "Public ID",
        description: "The asset public ID. For upload, leave empty to let Cloudinary generate one",
        placeholder: "folder/my-image",
      }),
    folder: z
      .string()
      .optional()
      .meta({
        ...on("asset", "upload"),
        title: "Folder",
        description: "Optional folder to upload the asset into",
        placeholder: "marketing/images",
      }),
    tags: z
      .string()
      .optional()
      .meta({
        ...on("asset", "upload"),
        title: "Tags",
        description: "Comma-separated tags to assign on upload",
        placeholder: "product,hero",
      }),
    overwrite: z
      .boolean()
      .default(false)
      .meta({
        ...on("asset", "upload"),
        title: "Overwrite",
        description: "Whether to overwrite an existing asset with the same public ID",
      }),
    invalidate: z
      .boolean()
      .default(false)
      .meta({
        ...on("asset", "destroy"),
        title: "Invalidate",
        description: "Whether to invalidate CDN cached copies",
      }),
    prefix: z
      .string()
      .optional()
      .meta({
        ...on("asset", "list"),
        title: "Prefix",
        description: "Only return assets whose public ID starts with this prefix",
        placeholder: "folder/",
      }),
    maxResults: z
      .number()
      .int()
      .min(1)
      .max(500)
      .default(10)
      .meta({
        ...on("asset", "list"),
        title: "Max Results",
        description: "Maximum number of assets to return",
      }),
    nextCursor: z
      .string()
      .optional()
      .meta({
        ...on("asset", "list"),
        title: "Next Cursor",
        description: "Cursor returned by a previous list request",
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

    if (config.resource === "asset" && config.operation === "upload") {
      const hasFile =
        (config.file && config.file.trim() !== "") ||
        (config.fileUrl && config.fileUrl.trim() !== "") ||
        (config.fileBase64 && config.fileBase64.trim() !== "");
      if (!hasFile) {
        context.addIssue({
          code: "custom",
          path: ["file"],
          message: '"file", "fileUrl", or "fileBase64" is needed to upload an asset',
        });
      }
    }

    if (
      config.resource === "asset" &&
      (config.operation === "get" || config.operation === "destroy")
    ) {
      if (!config.publicId || config.publicId.trim() === "") {
        context.addIssue({
          code: "custom",
          path: ["publicId"],
          message: `"publicId" is needed to ${config.operation} an asset`,
        });
      }
    }

    if (
      config.resource === "asset" &&
      (config.operation === "get" ||
        config.operation === "list" ||
        config.operation === "destroy") &&
      config.resourceType === "auto"
    ) {
      context.addIssue({
        code: "custom",
        path: ["resourceType"],
        message: '"auto" resource type is only supported for upload',
      });
    }
  });

export type CloudinaryConfig = z.output<typeof cloudinaryConfig>;
