// SPDX-License-Identifier: AGPL-3.0-only
import type { AsanaRequest } from "./api";
import type { AsanaConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Asana ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const splitIds = (value: string | undefined): string[] | undefined => {
  const items = value
    ?.split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items && items.length > 0 ? items : undefined;
};

const compact = (body: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined));

/** The Asana API request for one operation, without the network. */
export function buildRequest(config: AsanaConfig): AsanaRequest {
  const op = `${config.resource}.${config.operation}`;
  const optFields = optionalString(config.optFields);
  const queryWithOptFields = (
    query: Record<string, string | number | boolean | undefined> = {},
  ) => {
    if (optFields) query.opt_fields = optFields;
    return query;
  };

  switch (op) {
    case "task.create": {
      const data = compact({
        workspace: need(config.workspace, "workspace", op),
        name: need(config.name, "name", op),
        notes: optionalString(config.notes),
        assignee: optionalString(config.assignee),
        projects: splitIds(config.projectIds),
        due_on: optionalString(config.dueOn),
        due_at: optionalString(config.dueAt),
        completed: config.completed,
      });
      return {
        method: "POST",
        path: "/tasks",
        query: queryWithOptFields(),
        body: { data },
      };
    }
    case "task.get":
      return {
        method: "GET",
        path: `/tasks/${id(config.taskId, "taskId", op)}`,
        query: queryWithOptFields(),
      };
    case "task.update": {
      const data = compact({
        name: optionalString(config.name),
        notes: optionalString(config.notes),
        assignee: optionalString(config.assignee),
        projects: splitIds(config.projectIds),
        due_on: optionalString(config.dueOn),
        due_at: optionalString(config.dueAt),
        completed: config.completed,
      });
      return {
        method: "PUT",
        path: `/tasks/${id(config.taskId, "taskId", op)}`,
        query: queryWithOptFields(),
        body: { data },
      };
    }
    case "task.getMany": {
      const projectId = optionalString(config.projectId);
      const assignee = optionalString(config.assignee);
      const workspace = optionalString(config.workspace);
      const query: Record<string, string | number | boolean | undefined> = {};
      if (projectId) {
        query.project = projectId;
      } else {
        query.assignee = need(assignee, "assignee", op);
        query.workspace = need(workspace, "workspace", op);
      }
      return {
        method: "GET",
        path: "/tasks",
        query: queryWithOptFields(query),
      };
    }

    case "project.create": {
      const data = compact({
        workspace: need(config.workspace, "workspace", op),
        name: need(config.name, "name", op),
        notes: optionalString(config.notes),
        color: optionalString(config.color),
        archived: config.archived,
        due_on: optionalString(config.dueOn),
        start_on: optionalString(config.startOn),
        privacy_setting: optionalString(config.privacySetting),
      });
      return {
        method: "POST",
        path: "/projects",
        query: queryWithOptFields(),
        body: { data },
      };
    }
    case "project.get":
      return {
        method: "GET",
        path: `/projects/${id(config.projectId, "projectId", op)}`,
        query: queryWithOptFields(),
      };
    case "project.update": {
      const data = compact({
        name: optionalString(config.name),
        notes: optionalString(config.notes),
        color: optionalString(config.color),
        archived: config.archived,
        due_on: optionalString(config.dueOn),
        start_on: optionalString(config.startOn),
        privacy_setting: optionalString(config.privacySetting),
      });
      return {
        method: "PUT",
        path: `/projects/${id(config.projectId, "projectId", op)}`,
        query: queryWithOptFields(),
        body: { data },
      };
    }
    case "project.getMany": {
      const query = queryWithOptFields();
      if (config.archived !== undefined) query.archived = config.archived;
      return {
        method: "GET",
        path: `/workspaces/${id(config.workspace, "workspace", op)}/projects`,
        query,
      };
    }

    case "workspace.getMany":
      return {
        method: "GET",
        path: "/workspaces",
        query: queryWithOptFields(),
      };

    case "user.get":
      return {
        method: "GET",
        path: `/users/${id(config.userId, "userId", op)}`,
        query: queryWithOptFields(),
      };
    case "user.getMany": {
      const query = queryWithOptFields();
      const workspace = optionalString(config.workspace);
      if (workspace) query.workspace = workspace;
      return {
        method: "GET",
        path: "/users",
        query,
      };
    }
  }

  throw new Error(`Unknown Asana operation "${op}"`);
}
