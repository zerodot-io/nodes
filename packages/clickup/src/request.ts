// SPDX-License-Identifier: AGPL-3.0-only
import type { ClickUpRequest } from "./api";
import type { ClickUpConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`ClickUp ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The ClickUp API request for one operation, without the network. */
export function buildRequest(config: ClickUpConfig): ClickUpRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "task.create": {
      const body: Record<string, unknown> = {
        name: need(config.name, "name", op),
      };
      const description = optionalString(config.description);
      const markdownContent = optionalString(config.markdownContent);
      const status = optionalString(config.status);
      if (description !== undefined) body.description = description;
      if (markdownContent !== undefined) body.markdown_content = markdownContent;
      if (status !== undefined) body.status = status;
      if (config.priority !== undefined) body.priority = config.priority;
      return {
        method: "POST",
        path: `/api/v2/list/${id(config.listId, "listId", op)}/task`,
        body,
      };
    }
    case "task.get":
      return {
        method: "GET",
        path: `/api/v2/task/${id(config.taskId, "taskId", op)}`,
      };
    case "task.getMany": {
      const query: Record<string, string | number | boolean | undefined> = {
        archived: config.archived,
      };
      if (config.page !== undefined) query.page = config.page;
      return {
        method: "GET",
        path: `/api/v2/list/${id(config.listId, "listId", op)}/task`,
        query,
      };
    }
    case "task.update": {
      const body: Record<string, unknown> = {};
      const name = optionalString(config.name);
      const description = optionalString(config.description);
      const markdownContent = optionalString(config.markdownContent);
      const status = optionalString(config.status);
      if (name !== undefined) body.name = name;
      if (description !== undefined) body.description = description;
      if (markdownContent !== undefined) body.markdown_content = markdownContent;
      if (status !== undefined) body.status = status;
      if (config.priority !== undefined) body.priority = config.priority;
      return {
        method: "PUT",
        path: `/api/v2/task/${id(config.taskId, "taskId", op)}`,
        body,
      };
    }
    case "task.delete":
      return {
        method: "DELETE",
        path: `/api/v2/task/${id(config.taskId, "taskId", op)}`,
      };
    case "list.get":
      return {
        method: "GET",
        path: `/api/v2/list/${id(config.listId, "listId", op)}`,
      };
    case "list.getAll": {
      const spaceId = id(config.spaceId, "spaceId", op);
      const folderId = optionalString(config.folderId);
      if (folderId) {
        return {
          method: "GET",
          path: `/api/v2/folder/${encodeURIComponent(folderId)}/list`,
        };
      }
      return {
        method: "GET",
        path: `/api/v2/space/${spaceId}/list`,
      };
    }
    case "space.getAll":
      return {
        method: "GET",
        path: `/api/v2/team/${id(config.teamId, "teamId", op)}/space`,
      };
    case "folder.getAll":
      return {
        method: "GET",
        path: `/api/v2/space/${id(config.spaceId, "spaceId", op)}/folder`,
      };
  }

  throw new Error(`Unknown ClickUp operation "${op}"`);
}
