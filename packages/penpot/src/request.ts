// SPDX-License-Identifier: AGPL-3.0-only
import type { PenpotConfig } from "./config";

export type PenpotRequest = {
  command: string;
  body: Record<string, unknown>;
};

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Penpot ${operation} needs "${name}"`);
  return trimmed;
};

/** The Penpot RPC command for one operation, without the network. */
export function buildRequest(config: PenpotConfig): PenpotRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "profile.getProfile":
      return { command: "get-profile", body: {} };
    case "team.getTeams":
      return { command: "get-teams", body: {} };
    case "project.getProjects":
      return {
        command: "get-projects",
        body: { teamId: need(config.teamId, "teamId", op) },
      };
    case "file.getProjectFiles":
      return {
        command: "get-project-files",
        body: { projectId: need(config.projectId, "projectId", op) },
      };
    case "file.getFileInfo":
      return {
        command: "get-file-info",
        body: { id: need(config.fileId, "fileId", op) },
      };
    case "file.createFile": {
      const body: Record<string, unknown> = {
        projectId: need(config.projectId, "projectId", op),
        name: need(config.name, "name", op),
      };
      if (config.isShared) body.isShared = true;
      return { command: "create-file", body };
    }
    case "file.renameFile":
      return {
        command: "rename-file",
        body: {
          id: need(config.fileId, "fileId", op),
          name: need(config.name, "name", op),
        },
      };
    case "file.deleteFile":
      return {
        command: "delete-file",
        body: { id: need(config.fileId, "fileId", op) },
      };
  }

  throw new Error(`Unknown Penpot operation "${op}"`);
}
