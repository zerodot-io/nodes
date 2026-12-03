// SPDX-License-Identifier: AGPL-3.0-only
import type { GiteaRequest } from "./api";
import type { GiteaConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Gitea ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The Gitea API request for one operation, without the network. */
export function buildRequest(config: GiteaConfig): GiteaRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "issue.create": {
      const body: Record<string, unknown> = {
        title: need(config.title, "title", op),
      };
      const text = optionalString(config.body);
      if (text !== undefined) body.body = text;
      return {
        method: "POST",
        path: `/repos/${id(config.owner, "owner", op)}/${id(config.repo, "repo", op)}/issues`,
        body,
      };
    }
    case "issue.get":
      if (config.issueIndex === undefined) {
        throw new Error(`Gitea ${op} needs "issueIndex"`);
      }
      return {
        method: "GET",
        path: `/repos/${id(config.owner, "owner", op)}/${id(config.repo, "repo", op)}/issues/${config.issueIndex}`,
      };
    case "issue.list": {
      const query: Record<string, string | number | boolean | undefined> = {
        state: config.state,
        type: "issues",
      };
      if (config.page !== undefined) query.page = config.page;
      if (config.limit !== undefined) query.limit = config.limit;
      return {
        method: "GET",
        path: `/repos/${id(config.owner, "owner", op)}/${id(config.repo, "repo", op)}/issues`,
        query,
      };
    }
    case "repository.create": {
      const body: Record<string, unknown> = {
        name: need(config.repoName, "repoName", op),
      };
      const description = optionalString(config.description);
      if (description !== undefined) body.description = description;
      body.private = config.private;

      const owner = optionalString(config.owner);
      if (owner) {
        return {
          method: "POST",
          path: `/orgs/${encodeURIComponent(owner)}/repos`,
          body,
        };
      }
      return {
        method: "POST",
        path: "/user/repos",
        body,
      };
    }
    case "repository.get":
      return {
        method: "GET",
        path: `/repos/${id(config.owner, "owner", op)}/${id(config.repo, "repo", op)}`,
      };
    case "repository.list": {
      const query: Record<string, string | number | boolean | undefined> = {};
      if (config.page !== undefined) query.page = config.page;
      if (config.limit !== undefined) query.limit = config.limit;

      if (config.repoScope === "authenticated") {
        return { method: "GET", path: "/user/repos", query };
      }
      const owner = id(config.owner, "owner", op);
      if (config.repoScope === "user") {
        return { method: "GET", path: `/users/${owner}/repos`, query };
      }
      return { method: "GET", path: `/orgs/${owner}/repos`, query };
    }
  }

  throw new Error(`Unknown Gitea operation "${op}"`);
}
