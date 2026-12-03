// SPDX-License-Identifier: AGPL-3.0-only
import type { SentryRequest } from "./api";
import type { SentryConfig } from "./config";

const seg = encodeURIComponent;
const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};
const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = text(value);
  if (!trimmed) throw new Error(`Sentry ${operation} needs "${name}"`);
  return trimmed;
};
const compact = (body: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined));

/** Sentry API request for one operation, without the network. Lists return list: true. */
export function buildRequest(c: SentryConfig): SentryRequest & { list?: boolean } {
  const op = `${c.resource}.${c.operation}`;

  switch (op) {
    case "organization.list":
      return { method: "GET", path: "/api/0/organizations/", list: true };
    case "organization.get": {
      const org = seg(need(c.organizationSlug, "organizationSlug", op));
      return { method: "GET", path: `/api/0/organizations/${org}/` };
    }
    case "project.list": {
      const org = seg(need(c.organizationSlug, "organizationSlug", op));
      return { method: "GET", path: `/api/0/organizations/${org}/projects/`, list: true };
    }
    case "project.get": {
      const org = seg(need(c.organizationSlug, "organizationSlug", op));
      const project = seg(need(c.projectSlug, "projectSlug", op));
      return { method: "GET", path: `/api/0/projects/${org}/${project}/` };
    }
    case "issue.list": {
      const org = seg(need(c.organizationSlug, "organizationSlug", op));
      const project = seg(need(c.projectSlug, "projectSlug", op));
      return {
        method: "GET",
        path: `/api/0/projects/${org}/${project}/issues/`,
        query: { query: text(c.query) },
        list: true,
      };
    }
    case "issue.get": {
      const id = seg(need(c.issueId, "issueId", op));
      return { method: "GET", path: `/api/0/issues/${id}/` };
    }
    case "issue.update": {
      const id = seg(need(c.issueId, "issueId", op));
      return {
        method: "PUT",
        path: `/api/0/issues/${id}/`,
        body: compact({ status: text(c.status), assignedTo: text(c.assignedTo) }),
      };
    }
    case "issue.delete": {
      const id = seg(need(c.issueId, "issueId", op));
      return { method: "DELETE", path: `/api/0/issues/${id}/` };
    }
  }

  throw new Error(`Unknown Sentry operation "${op}"`);
}
