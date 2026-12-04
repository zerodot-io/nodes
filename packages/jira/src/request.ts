// SPDX-License-Identifier: AGPL-3.0-only
import { type JiraRequest, toAdf } from "./api";
import type { JiraConfig } from "./config";

const seg = encodeURIComponent;

const list = (text: string | undefined): string[] | undefined => {
  const items = text
    ?.split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items && items.length > 0 ? items : undefined;
};

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || value === "") throw new Error(`"${name}" is needed to ${operation}`);
  return value;
};

const compact = (body: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(body).filter(([, value]) => value !== undefined && value !== ""),
  ) as Record<string, string | number | boolean>;

const parseAdf = (value: string | undefined): Record<string, unknown> | undefined => {
  if (value === undefined) return undefined;
  const raw = value.trim();
  if (!raw) return undefined;
  if (raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        if (record.type === "doc") return record;
      }
    } catch {
      // Treat as plain text.
    }
  }
  return toAdf(value);
};

const issueFields = (c: JiraConfig, operation: string): Record<string, unknown> => {
  const fields: Record<string, unknown> = {};
  if (c.summary !== undefined) fields.summary = c.summary;
  const description = parseAdf(c.description);
  if (description !== undefined) fields.description = description;
  if (c.labels !== undefined) {
    const labels = list(c.labels);
    if (labels) fields.labels = labels;
  }
  if (c.priorityName) fields.priority = { name: c.priorityName };
  if (c.dueDate !== undefined && c.dueDate !== "") fields.duedate = c.dueDate;
  if (c.assigneeAccountId !== undefined) {
    fields.assignee = c.assigneeAccountId === "" ? null : { id: c.assigneeAccountId };
  }

  if (operation === "issue.create") {
    fields.project = { key: need(c.projectKey, "projectKey", operation) };
    if (c.issueTypeId) fields.issuetype = { id: c.issueTypeId };
    else if (c.issueTypeName) fields.issuetype = { name: c.issueTypeName };
    else {
      throw new Error('"issueTypeId" or "issueTypeName" is needed to issue.create');
    }
    if (!fields.summary) throw new Error('"summary" is needed to issue.create');
  }

  return compact(fields);
};

/** The API call for one operation, without the network. */
export function buildRequest(c: JiraConfig): JiraRequest & { list?: boolean } {
  const op = `${c.resource}.${c.operation}`;
  const issue = () => `/issue/${seg(need(c.issueIdOrKey, "issueIdOrKey", op))}`;

  switch (op) {
    case "myself.get":
    case "user.getCurrent":
      return { method: "GET", path: "/myself" };

    case "user.search":
      return {
        method: "GET",
        path: "/user/search",
        query: compact({
          query: c.query,
          accountId: c.accountId,
        }),
      };

    case "project.get":
      return {
        method: "GET",
        path: `/project/${seg(need(c.projectIdOrKey, "projectIdOrKey", op))}`,
      };
    case "project.getAll":
      return {
        method: "GET",
        path: "/project/search",
        query: compact({
          query: c.query,
          orderBy: c.orderBy,
          startAt: c.startAt,
          maxResults: c.maxResults,
        }),
        list: true,
        itemsKey: "values",
      };

    case "issue.get":
      return {
        method: "GET",
        path: issue(),
        query: compact({
          fields: list(c.fields)?.join(","),
          expand: list(c.expand)?.join(","),
        }),
      };
    case "issue.create":
      return {
        method: "POST",
        path: "/issue",
        body: { fields: issueFields(c, op) },
      };
    case "issue.update":
      return {
        method: "PUT",
        path: issue(),
        body: { fields: issueFields(c, op) },
      };
    case "issue.assign":
      return {
        method: "PUT",
        path: `${issue()}/assignee`,
        body: {
          accountId:
            c.assigneeAccountId === undefined
              ? (() => {
                  throw new Error('"assigneeAccountId" is needed to issue.assign');
                })()
              : c.assigneeAccountId === ""
                ? null
                : c.assigneeAccountId,
        },
      };
    case "issue.getTransitions":
      return { method: "GET", path: `${issue()}/transitions` };
    case "issue.transition":
      return {
        method: "POST",
        path: `${issue()}/transitions`,
        body: { transition: { id: need(c.transitionId, "transitionId", op) } },
      };
    case "issue.search":
      return {
        method: "GET",
        path: "/search/jql",
        query: compact({
          jql: need(c.jql, "jql", op),
          maxResults: c.maxResults,
          fields: list(c.fields)?.join(","),
          expand: list(c.expand)?.join(","),
        }),
        list: true,
        pageToken: true,
      };

    case "issueComment.add":
      return {
        method: "POST",
        path: `${issue()}/comment`,
        body: {
          body: parseAdf(need(c.commentBody, "commentBody", op)),
        },
      };
    case "issueComment.getAll":
      return {
        method: "GET",
        path: `${issue()}/comment`,
        query: compact({
          startAt: c.startAt,
          maxResults: c.maxResults,
          orderBy: c.orderBy,
          expand: list(c.expand)?.join(","),
        }),
        list: true,
        itemsKey: "comments",
      };
  }

  throw new Error(`Unknown Jira operation "${op}"`);
}
