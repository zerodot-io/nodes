// SPDX-License-Identifier: AGPL-3.0-only
import type { LoadOptionsField } from "@zerodot/node-sdk";
import { z } from "zod";

// Resource and operation names follow the Nextcloud WebDAV and OCS APIs.

export const RESOURCES = ["file", "folder", "share", "trashbin", "user", "group"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  file: [
    "list",
    "search",
    "get",
    "download",
    "upload",
    "createFromText",
    "copy",
    "move",
    "delete",
    "setFavorite",
  ],
  folder: ["create", "list", "get", "copy", "move", "delete"],
  share: ["create", "get", "getAll", "update", "delete"],
  trashbin: ["list", "restore", "delete", "empty"],
  user: [
    "getCurrent",
    "getAll",
    "get",
    "create",
    "update",
    "enable",
    "disable",
    "delete",
    "getGroups",
    "addToGroup",
    "removeFromGroup",
  ],
  group: ["getAll", "getMembers", "create", "delete"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const AUTHENTICATION = ["api", "oAuth2"] as const;

export const SHARE_TYPES = ["0", "1", "3", "4", "6", "7", "10"] as const;

export const USER_UPDATE_KEYS = [
  "email",
  "displayname",
  "quota",
  "password",
  "phone",
  "address",
  "website",
  "twitter",
  "fediverse",
  "organisation",
  "role",
  "headline",
  "biography",
  "locale",
  "timezone",
  "language",
] as const;

type Rule = {
  resource: string[];
  operation?: string[];
  returnAll?: unknown[];
  shareType?: string[];
};

const rule = (resource: Resource, ...operation: string[]): Rule => ({
  resource: [resource],
  operation,
});

const show = (...rules: Rule[]) => ({
  showWhen: rules.length === 1 ? (rules[0] as Rule) : rules,
});

const loads = (loadOptions: string, searchable = true): LoadOptionsField => ({
  loadOptions,
  searchable,
});

const PATH_RULES = [
  rule(
    "file",
    "list",
    "search",
    "get",
    "download",
    "upload",
    "createFromText",
    "copy",
    "move",
    "delete",
    "setFavorite",
  ),
  rule("folder", "create", "list", "get", "copy", "move", "delete"),
  rule("share", "create", "getAll"),
];

const DEST_RULES = [rule("file", "copy", "move"), rule("folder", "copy", "move")];

const PAGED_RULES = [
  rule("file", "list", "search"),
  rule("folder", "list"),
  rule("trashbin", "list"),
  rule("user", "getAll"),
  rule("group", "getAll"),
];

const USER_ID_RULES = [
  rule(
    "user",
    "get",
    "create",
    "update",
    "enable",
    "disable",
    "delete",
    "getGroups",
    "addToGroup",
    "removeFromGroup",
  ),
];

const GROUP_ID_RULES = [
  rule("user", "addToGroup", "removeFromGroup"),
  rule("group", "getMembers", "create", "delete"),
];

const SHARE_MUTATE_RULES = [rule("share", "create", "update")];

export const nextcloudConfig = z
  .object({
    authentication: z
      .enum(AUTHENTICATION)
      .default("api")
      .meta({
        title: "Authentication",
        labels: { api: "User Name & App Password", oAuth2: "OAuth2" },
        hints: {
          api: "Connect with a Nextcloud user name and app password",
          oAuth2: "Sign in through Nextcloud OAuth 2.0",
        },
      }),
    resource: z
      .enum(RESOURCES)
      .default("file")
      .meta({
        labels: {
          file: "File",
          folder: "Folder",
          share: "Share",
          trashbin: "Trashbin",
          user: "User",
          group: "Group",
        },
        hints: {
          file: "List, search, download, upload, copy, move, and delete files",
          folder: "Create, list, copy, move, and delete folders",
          share: "Create, list, update, and delete file or folder shares",
          trashbin: "List, restore, or permanently delete trashed items",
          user: "Read, create, update, enable, disable, and delete users",
          group: "List, create, and delete groups and read group members",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          search: "Search",
          get: "Get",
          download: "Download",
          upload: "Upload",
          createFromText: "Create From Text",
          copy: "Copy",
          move: "Move",
          delete: "Delete",
          setFavorite: "Set Favorite",
          create: "Create",
          getAll: "Get Many",
          update: "Update",
          restore: "Restore",
          empty: "Empty",
          getCurrent: "Get Current",
          enable: "Enable",
          disable: "Disable",
          getGroups: "Get Groups",
          addToGroup: "Add to Group",
          removeFromGroup: "Remove from Group",
          getMembers: "Get Members",
        },
        hints: {
          list: "List files and folders in a folder",
          search: "Search files and folders by name or MIME type",
          get: "Get metadata for a file, folder, or share",
          download: "Download a file as binary data",
          upload: "Upload binary data from the input to Nextcloud",
          createFromText: "Create or overwrite a file from text",
          copy: "Copy a file or folder to another path",
          move: "Move or rename a file or folder",
          delete: "Delete a file, folder, share, user, group, or trashed item",
          setFavorite: "Mark or unmark a file as favorite",
          create: "Create a new folder, share, user, or group",
          getAll: "Get many shares, users, or groups",
          update: "Update a share or a user attribute",
          restore: "Restore a trashed file or folder to its original path",
          empty: "Permanently delete every item in the trashbin",
          getCurrent: "Get the profile of the authenticated user",
          enable: "Enable a disabled user",
          disable: "Disable a user account",
          getGroups: "List groups a user belongs to",
          addToGroup: "Add a user to a group",
          removeFromGroup: "Remove a user from a group",
          getMembers: "List members of a group",
        },
      }),

    // File & Folder fields
    path: z
      .string()
      .optional()
      .meta({
        ...show(...PATH_RULES),
        title: "Path",
        placeholder: "/Documents/report.pdf",
        description:
          "Path in Nextcloud, such as /Documents/report.pdf. For List or Search, leave empty for the root folder",
        requiredWhen: [
          {
            resource: ["file"],
            operation: [
              "get",
              "download",
              "createFromText",
              "copy",
              "move",
              "delete",
              "setFavorite",
            ],
          },
          { resource: ["folder"], operation: ["create", "get", "copy", "move", "delete"] },
          { resource: ["share"], operation: ["create"] },
        ],
      }),
    destinationPath: z
      .string()
      .optional()
      .meta({
        ...show(...DEST_RULES),
        title: "Destination Path",
        placeholder: "/Archive/report.pdf",
        description: "Target path for the copied or moved file or folder",
        requiredWhenShown: true,
      }),
    overwrite: z
      .boolean()
      .default(false)
      .meta({
        ...show(...DEST_RULES),
        title: "Overwrite",
        description: "Replace the destination if it already exists",
      }),
    createParents: z
      .boolean()
      .default(true)
      .meta({
        ...show(rule("folder", "create"), rule("file", "upload", "createFromText")),
        title: "Create Parent Folders",
        description: "Create missing parent folders automatically before writing",
      }),
    binaryPropertyName: z
      .string()
      .default("data")
      .meta({
        ...show(rule("file", "download", "upload")),
        title: "Binary Property",
        description: "Field name under binary where the file bytes are read or stored",
      }),
    content: z
      .string()
      .optional()
      .meta({
        ...show(rule("file", "createFromText")),
        title: "Text Content",
        multiline: true,
        description: "UTF-8 text to write to the file",
      }),
    contentType: z
      .string()
      .optional()
      .meta({
        ...show(rule("file", "upload", "createFromText")),
        title: "Content Type",
        placeholder: "text/plain",
        description: "Optional MIME type of the uploaded file",
      }),
    favorite: z
      .boolean()
      .default(true)
      .meta({
        ...show(rule("file", "setFavorite")),
        title: "Favorite",
        description: "Set true to mark as favorite, or false to unmark",
      }),
    recursive: z
      .boolean()
      .default(false)
      .meta({
        ...show(rule("file", "list"), rule("folder", "list")),
        title: "Recursive",
        description: "Include items from subfolders as well",
      }),
    itemType: z
      .enum(["all", "files", "folders"])
      .default("all")
      .meta({
        ...show(rule("file", "list")),
        title: "Item Type",
        labels: { all: "Files and Folders", files: "Files Only", folders: "Folders Only" },
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...show(rule("file", "search"), rule("user", "getAll"), rule("group", "getAll")),
        title: "Search Query",
        description: "Filter by name or search term",
      }),
    mimeTypeFilter: z
      .string()
      .optional()
      .meta({
        ...show(rule("file", "search")),
        title: "MIME Type Filter",
        placeholder: "application/pdf",
        description: "Optional MIME type filter, such as application/pdf or image/%",
      }),

    // Paging
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...show(...PAGED_RULES),
        title: "Return All",
        description: "Return all matching items up to 10,000",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(10_000)
      .default(100)
      .meta({
        ...show(...PAGED_RULES),
        hideWhen: { returnAll: [true] },
        title: "Limit",
        description: "Maximum number of items to return",
      }),
    offset: z
      .number()
      .int()
      .min(0)
      .default(0)
      .meta({
        ...show(rule("user", "getAll"), rule("group", "getAll")),
        title: "Offset",
        description: "Number of records to skip before returning results",
      }),

    // Share fields
    shareId: z
      .string()
      .optional()
      .meta({
        ...show(rule("share", "get", "update", "delete")),
        title: "Share ID",
        description: "Numeric ID of the share",
        ...loads("getShares", false),
        requiredWhenShown: true,
      }),
    shareType: z
      .enum(SHARE_TYPES)
      .default("3")
      .meta({
        ...show(rule("share", "create")),
        title: "Share Type",
        labels: {
          "0": "User",
          "1": "Group",
          "3": "Public Link",
          "4": "Email",
          "6": "Federated Cloud ID",
          "7": "Circle",
          "10": "Talk Conversation",
        },
      }),
    shareWith: z
      .string()
      .optional()
      .meta({
        ...show(rule("share", "create")),
        hideWhen: { shareType: ["3"] },
        title: "Share With",
        description: "User name, group ID, email address, federated ID, circle ID, or room token",
        requiredWhenShown: true,
      }),
    permissions: z
      .number()
      .int()
      .min(1)
      .max(31)
      .optional()
      .meta({
        ...show(...SHARE_MUTATE_RULES),
        title: "Permissions",
        description:
          "Bitmask: 1=Read, 2=Update, 4=Create, 8=Delete, 16=Share (15=Read/Write, 31=All)",
      }),
    sharePassword: z
      .string()
      .optional()
      .meta({
        ...show(...SHARE_MUTATE_RULES),
        title: "Password",
        description: "Optional password to protect the share",
      }),
    expireDate: z
      .string()
      .optional()
      .meta({
        ...show(...SHARE_MUTATE_RULES),
        title: "Expire Date",
        placeholder: "YYYY-MM-DD",
        description: "Optional expiration date formatted as YYYY-MM-DD",
      }),
    publicUpload: z
      .boolean()
      .optional()
      .meta({
        ...show(...SHARE_MUTATE_RULES),
        title: "Public Upload",
        description: "Allow public uploads to a shared folder",
      }),
    note: z
      .string()
      .optional()
      .meta({
        ...show(...SHARE_MUTATE_RULES),
        title: "Note",
        description: "Optional note for the share recipient",
      }),
    label: z
      .string()
      .optional()
      .meta({
        ...show(...SHARE_MUTATE_RULES),
        title: "Label",
        description: "Optional label for the share link",
      }),
    reshares: z
      .boolean()
      .default(false)
      .meta({
        ...show(rule("share", "getAll")),
        title: "Include Reshares",
        description: "Also return shares from other users",
      }),
    subfiles: z
      .boolean()
      .default(false)
      .meta({
        ...show(rule("share", "getAll")),
        title: "Include Subfiles",
        description: "Return shares inside the folder given in Path",
      }),

    // Trashbin fields
    trashItem: z
      .string()
      .optional()
      .meta({
        ...show(rule("trashbin", "restore", "delete")),
        title: "Trash Item",
        description: "Trashbin item name (from Trashbin List, e.g. report.pdf.d1700000000)",
        ...loads("getTrashItems", false),
        requiredWhenShown: true,
      }),

    // User & Group fields
    userId: z
      .string()
      .optional()
      .meta({
        ...show(...USER_ID_RULES),
        title: "User ID",
        description: "Nextcloud user ID",
        ...loads("getUsers"),
        requiredWhenShown: true,
      }),
    userPassword: z
      .string()
      .optional()
      .meta({
        ...show(rule("user", "create")),
        title: "Password",
        description: "Initial password for the new user (optional if email invite is used)",
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...show(rule("user", "create")),
        title: "Email",
        description: "Email address of the new user",
      }),
    displayName: z
      .string()
      .optional()
      .meta({
        ...show(rule("user", "create")),
        title: "Display Name",
        description: "Display name of the new user",
      }),
    groups: z
      .string()
      .optional()
      .meta({
        ...show(rule("user", "create")),
        title: "Groups",
        placeholder: "team,editors",
        description: "Comma-separated group IDs to add the user to",
      }),
    quota: z
      .string()
      .optional()
      .meta({
        ...show(rule("user", "create")),
        title: "Quota",
        placeholder: "5 GB",
        description: 'Storage quota (for example "5 GB" or "none")',
      }),
    language: z
      .string()
      .optional()
      .meta({
        ...show(rule("user", "create")),
        title: "Language",
        placeholder: "en",
        description: "Two-letter language code for the user",
      }),
    updateKey: z
      .enum(USER_UPDATE_KEYS)
      .default("displayname")
      .meta({
        ...show(rule("user", "update")),
        title: "Field",
        description: "User attribute to update",
      }),
    updateValue: z
      .string()
      .optional()
      .meta({
        ...show(rule("user", "update")),
        title: "Value",
        description: "New value for the selected field",
        requiredWhenShown: true,
      }),
    groupId: z
      .string()
      .optional()
      .meta({
        ...show(...GROUP_ID_RULES),
        title: "Group ID",
        description: "Name or ID of the group",
        ...loads("getGroups"),
        requiredWhenShown: true,
      }),

    timeoutMs: z.number().int().min(1000).max(300_000).default(30_000).meta({
      title: "Timeout (ms)",
    }),
  })
  .superRefine((cfg, ctx) => {
    const allowed: readonly string[] = OPERATIONS_OF[cfg.resource];
    if (!allowed.includes(cfg.operation)) {
      ctx.addIssue({
        code: "custom",
        path: ["operation"],
        message: `"${cfg.operation}" is not an operation of "${cfg.resource}". Use: ${allowed.join(", ")}`,
      });
    }
  });

export type NextcloudConfig = z.output<typeof nextcloudConfig>;
