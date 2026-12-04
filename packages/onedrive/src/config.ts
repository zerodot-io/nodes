// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["file", "folder"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  file: ["list", "get", "download", "upload", "delete", "copy", "move", "search"],
  folder: ["create", "list", "delete"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

type Rule = { resource: string[]; operation?: string[] };

const rule = (resource: Resource, ...operation: string[]): Rule => ({
  resource: [resource],
  operation,
});

const show = (...rules: Rule[]) => ({
  showWhen: rules.length === 1 ? (rules[0] as Rule) : rules,
});

const ON_ITEM = [
  rule("file", "get", "download", "delete", "copy", "move"),
  rule("folder", "delete"),
];
const NEEDS_PARENT = [rule("file", "list", "upload"), rule("folder", "create", "list")];
const NEEDS_DESTINATION = [rule("file", "copy", "move")];

export const onedriveConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("file")
      .meta({
        labels: { file: "File", folder: "Folder" },
        hints: {
          file: "Find, read, upload, copy, move, and delete files",
          folder: "Create, list, and delete folders",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          get: "Get",
          download: "Download",
          upload: "Upload",
          delete: "Delete",
          copy: "Copy",
          move: "Move",
          search: "Search",
          create: "Create",
        },
      }),
    itemId: z
      .string()
      .optional()
      .meta({
        ...show(...ON_ITEM),
        title: "Item ID",
        description: "The ID of the file or folder. Leave empty when using Path",
      }),
    path: z
      .string()
      .optional()
      .meta({
        ...show(rule("file", "get", "download")),
        title: "Path",
        description:
          "A path from the drive root, for example /Documents/report.pdf. Used when Item ID is empty",
      }),
    parentId: z
      .string()
      .default("root")
      .meta({
        ...show(...NEEDS_PARENT),
        title: "Parent ID",
        description: "The ID of the parent folder. Use root for the top-level OneDrive folder",
      }),
    destinationParentId: z
      .string()
      .optional()
      .meta({
        ...show(...NEEDS_DESTINATION),
        title: "Destination Parent ID",
        description: "The ID of the destination folder",
        requiredWhenShown: true,
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...show(rule("file", "upload", "copy", "move"), rule("folder", "create")),
        title: "Name",
        description: "File or folder name. For copy/move, empty keeps the current name",
        requiredWhen: [
          { resource: ["file"], operation: ["upload"] },
          { resource: ["folder"], operation: ["create"] },
        ],
      }),
    content: z
      .string()
      .optional()
      .meta({
        ...show(rule("file", "upload")),
        title: "Text Content",
        description: "Text to upload. Used when no binary input property is provided",
        ui: "textarea",
      }),
    binaryPropertyName: z
      .string()
      .default("data")
      .meta({
        ...show(rule("file", "download", "upload")),
        title: "Binary Property",
        description:
          "Name of the binary property to read from the input, or to write the download to",
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...show(rule("file", "search")),
        title: "Query",
        description: "Search query for OneDrive",
        requiredWhenShown: true,
      }),
    conflictBehavior: z
      .enum(["rename", "fail", "replace"])
      .default("rename")
      .meta({
        ...show(rule("folder", "create")),
        title: "Conflict Behavior",
        labels: { rename: "Rename", fail: "Fail", replace: "Replace" },
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...show(rule("file", "list", "search"), rule("folder", "list")),
        title: "Return All",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(200)
      .default(50)
      .meta({
        showWhen: [
          { resource: ["file"], operation: ["list", "search"], returnAll: [false] },
          { resource: ["folder"], operation: ["list"], returnAll: [false] },
        ],
        title: "Limit",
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
      config.resource === "file" &&
      ["get", "download", "delete", "copy", "move"].includes(config.operation)
    ) {
      const hasId = !!config.itemId?.trim();
      const hasPath = !!config.path?.trim() && ["get", "download"].includes(config.operation);
      if (!hasId && !hasPath) {
        context.addIssue({
          code: "custom",
          path: ["itemId"],
          message:
            config.operation === "get" || config.operation === "download"
              ? '"itemId" or "path" is needed'
              : '"itemId" is needed',
        });
      }
    }
    if (config.resource === "folder" && config.operation === "delete" && !config.itemId?.trim()) {
      context.addIssue({ code: "custom", path: ["itemId"], message: '"itemId" is needed' });
    }
  });

export type OnedriveConfig = z.output<typeof onedriveConfig>;
