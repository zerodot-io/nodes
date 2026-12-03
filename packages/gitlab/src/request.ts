// SPDX-License-Identifier: AGPL-3.0-only
import type { GitLabRequest } from "./api";
import type { GitLabConfig } from "./config";

const seg = encodeURIComponent;

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = text(value);
  if (!trimmed) throw new Error(`GitLab ${operation} needs "${name}"`);
  return trimmed;
};

const needNum = (value: number | undefined, name: string, operation: string): number => {
  if (value === undefined || Number.isNaN(value))
    throw new Error(`GitLab ${operation} needs "${name}"`);
  return value;
};

const compact = (body: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined));

/** GitLab API request for one operation, without the network. Lists return list: true. */
export function buildRequest(c: GitLabConfig): GitLabRequest & { list?: boolean } {
  const op = `${c.resource}.${c.operation}`;

  switch (op) {
    case "project.get": {
      const id = seg(need(c.projectId, "projectId", op));
      return { method: "GET", path: `/projects/${id}` };
    }
    case "project.list":
      return {
        method: "GET",
        path: "/projects",
        query: {
          search: text(c.search),
          owned: c.owned === undefined ? undefined : String(c.owned),
        },
        list: true,
      };

    case "issue.list": {
      const id = seg(need(c.projectId, "projectId", op));
      return {
        method: "GET",
        path: `/projects/${id}/issues`,
        query: { state: text(c.state), labels: text(c.labels) },
        list: true,
      };
    }
    case "issue.get": {
      const id = seg(need(c.projectId, "projectId", op));
      const iid = needNum(c.iid, "iid", op);
      return { method: "GET", path: `/projects/${id}/issues/${iid}` };
    }
    case "issue.create": {
      const id = seg(need(c.projectId, "projectId", op));
      return {
        method: "POST",
        path: `/projects/${id}/issues`,
        body: compact({
          title: need(c.title, "title", op),
          description: text(c.description),
          labels: text(c.labels),
        }),
      };
    }
    case "issue.update": {
      const id = seg(need(c.projectId, "projectId", op));
      const iid = needNum(c.iid, "iid", op);
      return {
        method: "PUT",
        path: `/projects/${id}/issues/${iid}`,
        body: compact({
          title: text(c.title),
          description: text(c.description),
          state_event: c.state === "closed" ? "close" : c.state === "opened" ? "reopen" : undefined,
          labels: text(c.labels),
        }),
      };
    }
    case "issue.createNote": {
      const id = seg(need(c.projectId, "projectId", op));
      const iid = needNum(c.iid, "iid", op);
      return {
        method: "POST",
        path: `/projects/${id}/issues/${iid}/notes`,
        body: { body: need(c.body, "body", op) },
      };
    }

    case "mergeRequest.list": {
      const id = seg(need(c.projectId, "projectId", op));
      return {
        method: "GET",
        path: `/projects/${id}/merge_requests`,
        query: { state: text(c.state), labels: text(c.labels) },
        list: true,
      };
    }
    case "mergeRequest.get": {
      const id = seg(need(c.projectId, "projectId", op));
      const iid = needNum(c.iid, "iid", op);
      return { method: "GET", path: `/projects/${id}/merge_requests/${iid}` };
    }
    case "mergeRequest.create": {
      const id = seg(need(c.projectId, "projectId", op));
      return {
        method: "POST",
        path: `/projects/${id}/merge_requests`,
        body: compact({
          source_branch: need(c.sourceBranch, "sourceBranch", op),
          target_branch: need(c.targetBranch, "targetBranch", op),
          title: need(c.title, "title", op),
          description: text(c.description),
          labels: text(c.labels),
        }),
      };
    }
    case "mergeRequest.update": {
      const id = seg(need(c.projectId, "projectId", op));
      const iid = needNum(c.iid, "iid", op);
      return {
        method: "PUT",
        path: `/projects/${id}/merge_requests/${iid}`,
        body: compact({
          title: text(c.title),
          description: text(c.description),
          state_event: c.state === "close" ? "close" : c.state === "reopen" ? "reopen" : undefined,
          labels: text(c.labels),
        }),
      };
    }
    case "mergeRequest.createNote": {
      const id = seg(need(c.projectId, "projectId", op));
      const iid = needNum(c.iid, "iid", op);
      return {
        method: "POST",
        path: `/projects/${id}/merge_requests/${iid}/notes`,
        body: { body: need(c.body, "body", op) },
      };
    }

    case "branch.list": {
      const id = seg(need(c.projectId, "projectId", op));
      return { method: "GET", path: `/projects/${id}/repository/branches`, list: true };
    }
    case "branch.get": {
      const id = seg(need(c.projectId, "projectId", op));
      const branch = seg(need(c.branch, "branch", op));
      return { method: "GET", path: `/projects/${id}/repository/branches/${branch}` };
    }
    case "branch.create": {
      const id = seg(need(c.projectId, "projectId", op));
      return {
        method: "POST",
        path: `/projects/${id}/repository/branches`,
        query: { branch: need(c.branch, "branch", op), ref: need(c.ref, "ref", op) },
      };
    }
    case "branch.delete": {
      const id = seg(need(c.projectId, "projectId", op));
      const branch = seg(need(c.branch, "branch", op));
      return { method: "DELETE", path: `/projects/${id}/repository/branches/${branch}` };
    }
  }

  throw new Error(`Unknown GitLab operation "${op}"`);
}
