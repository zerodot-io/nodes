// SPDX-License-Identifier: AGPL-3.0-only
import type { PlaneRequest } from "./api";
import type { PlaneConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Plane ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The Plane API request for one operation, without the network. */
export function buildRequest(config: PlaneConfig): PlaneRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "project.list": {
      const query: Record<string, string | number | boolean | undefined> = {};
      if (config.perPage !== undefined) query.per_page = config.perPage;
      return {
        method: "GET",
        path: `/api/v2/workspaces/${id(config.workspaceSlug, "workspaceSlug", op)}/projects/`,
        query,
      };
    }
    case "project.get":
      return {
        method: "GET",
        path: `/api/v2/workspaces/${id(config.workspaceSlug, "workspaceSlug", op)}/projects/${id(config.projectId, "projectId", op)}/`,
      };
    case "issue.create": {
      const body: Record<string, unknown> = {
        name: need(config.name, "name", op),
      };
      const descriptionHtml = optionalString(config.descriptionHtml);
      const stateId = optionalString(config.stateId);
      if (descriptionHtml !== undefined) body.description_html = descriptionHtml;
      if (config.priority !== undefined) body.priority = config.priority;
      if (stateId !== undefined) body.state_id = stateId;
      return {
        method: "POST",
        path: `/api/v2/workspaces/${id(config.workspaceSlug, "workspaceSlug", op)}/projects/${id(config.projectId, "projectId", op)}/work-items/`,
        body,
      };
    }
    case "issue.get":
      return {
        method: "GET",
        path: `/api/v2/workspaces/${id(config.workspaceSlug, "workspaceSlug", op)}/projects/${id(config.projectId, "projectId", op)}/work-items/${id(config.issueId, "issueId", op)}/`,
      };
    case "issue.list": {
      const query: Record<string, string | number | boolean | undefined> = {};
      if (config.perPage !== undefined) query.per_page = config.perPage;
      return {
        method: "GET",
        path: `/api/v2/workspaces/${id(config.workspaceSlug, "workspaceSlug", op)}/projects/${id(config.projectId, "projectId", op)}/work-items/`,
        query,
      };
    }
  }

  throw new Error(`Unknown Plane operation "${op}"`);
}
