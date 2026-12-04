// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["profile", "team", "project", "file"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  profile: ["getProfile"],
  team: ["getTeams"],
  project: ["getProjects"],
  file: ["getProjectFiles", "getFileInfo", "createFile", "renameFile", "deleteFile"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const penpotConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("profile")
      .meta({
        labels: {
          profile: "Profile",
          team: "Team",
          project: "Project",
          file: "File",
        },
        hints: {
          profile: "Get the authenticated Penpot profile",
          team: "List teams available to the authenticated user",
          project: "List projects in a team",
          file: "List, inspect, create, rename, or delete files",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getProfile")
      .meta({
        labels: {
          getProfile: "Get Profile",
          getTeams: "List Teams",
          getProjects: "List Projects",
          getProjectFiles: "List Project Files",
          getFileInfo: "Get File Info",
          createFile: "Create File",
          renameFile: "Rename File",
          deleteFile: "Delete File",
        },
        hints: {
          getProfile: "Get the authenticated user's profile",
          getTeams: "List teams for the authenticated user",
          getProjects: "List projects in a team",
          getProjectFiles: "List files in a project",
          getFileInfo: "Get metadata for a file",
          createFile: "Create a file in a project",
          renameFile: "Rename a file",
          deleteFile: "Delete a file",
        },
      }),
    teamId: z
      .string()
      .optional()
      .meta({
        ...on("project", "getProjects"),
        title: "Team ID",
        description: "The team ID",
        requiredWhenShown: true,
      }),
    projectId: z
      .string()
      .optional()
      .meta({
        ...on("file", "getProjectFiles", "createFile"),
        title: "Project ID",
        description: "The project ID",
        requiredWhenShown: true,
      }),
    fileId: z
      .string()
      .optional()
      .meta({
        ...on("file", "getFileInfo", "renameFile", "deleteFile"),
        title: "File ID",
        description: "The file ID",
        requiredWhenShown: true,
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on("file", "createFile", "renameFile"),
        title: "Name",
        description: "The file name",
        requiredWhenShown: true,
      }),
    isShared: z
      .boolean()
      .default(false)
      .meta({
        ...on("file", "createFile"),
        title: "Shared",
        description: "Create the file as a shared library",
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

    const needs = (field: "teamId" | "projectId" | "fileId" | "name", label: string) => {
      const value = config[field];
      if (typeof value !== "string" || value.trim() === "") {
        context.addIssue({
          code: "custom",
          path: [field],
          message: `${config.resource}.${config.operation} needs ${label}`,
        });
      }
    };

    if (config.resource === "project" && config.operation === "getProjects") {
      needs("teamId", "a team ID");
    }
    if (config.resource === "file" && config.operation === "getProjectFiles") {
      needs("projectId", "a project ID");
    }
    if (config.resource === "file" && config.operation === "getFileInfo") {
      needs("fileId", "a file ID");
    }
    if (config.resource === "file" && config.operation === "createFile") {
      needs("projectId", "a project ID");
      needs("name", "a name");
    }
    if (config.resource === "file" && config.operation === "renameFile") {
      needs("fileId", "a file ID");
      needs("name", "a name");
    }
    if (config.resource === "file" && config.operation === "deleteFile") {
      needs("fileId", "a file ID");
    }
  });

export type PenpotConfig = z.output<typeof penpotConfig>;
