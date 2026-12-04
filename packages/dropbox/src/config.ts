// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the Dropbox API v2.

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

const PATH_OPS = [
  rule("file", "list", "get", "download", "upload", "delete", "search"),
  rule("folder", "create", "list", "delete"),
];
const LIST_OPS = [rule("file", "list"), rule("folder", "list")];
const SEARCH_OR_LIST = [rule("file", "list", "search"), rule("folder", "list")];

export const dropboxConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("file")
      .meta({
        labels: { file: "File", folder: "Folder" },
        hints: {
          file: "List, get, download, upload, search, copy, move, and delete files",
          folder: "Create, list, and delete folders",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          get: "Get Metadata",
          download: "Download",
          upload: "Upload",
          delete: "Delete",
          copy: "Copy",
          move: "Move",
          search: "Search",
          create: "Create",
        },
        hints: {
          list: "List files and folders in a path",
          get: "Get metadata for a file or folder",
          download: "Download a file as binary data",
          upload: "Upload text or binary data to a path",
          delete: "Delete a file or folder",
          copy: "Copy a file or folder to another path",
          move: "Move a file or folder to another path",
          search: "Search for files and folders",
          create: "Create a folder",
        },
      }),
    path: z
      .string()
      .optional()
      .meta({
        ...show(...PATH_OPS),
        title: "Path",
        description:
          "A Dropbox path like /Documents/file.txt, or an id like id:.... For list operations, empty means the root folder.",
        requiredWhen: [
          { resource: ["file"], operation: ["get", "download", "upload", "delete"] },
          { resource: ["folder"], operation: ["create", "delete"] },
        ],
      }),
    fromPath: z
      .string()
      .optional()
      .meta({
        ...show(rule("file", "copy", "move")),
        title: "From Path",
        description: "The source path or ID",
        requiredWhenShown: true,
      }),
    toPath: z
      .string()
      .optional()
      .meta({
        ...show(rule("file", "copy", "move")),
        title: "To Path",
        description: "The destination path",
        requiredWhenShown: true,
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...show(rule("file", "search")),
        title: "Query",
        description: "Text to search for",
        requiredWhenShown: true,
      }),
    recursive: z
      .boolean()
      .default(false)
      .meta({
        ...show(...LIST_OPS),
        title: "Recursive",
        description: "Include files and folders in subfolders",
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...show(...SEARCH_OR_LIST),
        title: "Return All",
        description: "Fetch every page of results",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(2000)
      .default(100)
      .meta({
        showWhen: [
          { resource: ["file"], operation: ["list", "search"], returnAll: [false] },
          { resource: ["folder"], operation: ["list"], returnAll: [false] },
        ],
        title: "Limit",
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
    content: z
      .string()
      .optional()
      .meta({
        ...show(rule("file", "upload")),
        title: "Text Content",
        ui: "textarea",
        description: "If set, this text is uploaded instead of binary input",
      }),
    mode: z
      .enum(["add", "overwrite"])
      .default("add")
      .meta({
        ...show(rule("file", "upload")),
        title: "Mode",
        labels: { add: "Add", overwrite: "Overwrite" },
        hints: {
          add: "Fail if a file already exists at the path",
          overwrite: "Replace the file at the path",
        },
      }),
    autorename: z
      .boolean()
      .default(false)
      .meta({
        ...show(rule("file", "upload", "copy", "move"), rule("folder", "create")),
        title: "Autorename",
        description: "Rename automatically if there is a conflict",
      }),
    mute: z
      .boolean()
      .default(false)
      .meta({
        ...show(rule("file", "upload")),
        title: "Mute",
        description: "Do not notify users about this change",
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

export type DropboxConfig = z.output<typeof dropboxConfig>;
