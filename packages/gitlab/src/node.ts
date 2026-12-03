// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callGitLab, callGitLabList, GITLAB_TOKEN_CREDENTIAL, gitlabAccess } from "./api";
import { gitlabConfig } from "./config";
import { GITLAB_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "gitlab.api",
  label: "GitLab",
  description: "Work with issues, merge requests, projects, and branches in GitLab",
  category: "integration",
  app: "GitLab",
  actions: [
    { label: "Create an issue", config: { resource: "issue", operation: "create" } },
    { label: "Get an issue", config: { resource: "issue", operation: "get" } },
    { label: "List issues", config: { resource: "issue", operation: "list" } },
    { label: "Update an issue", config: { resource: "issue", operation: "update" } },
    { label: "Create an issue note", config: { resource: "issue", operation: "createNote" } },
    { label: "Create a merge request", config: { resource: "mergeRequest", operation: "create" } },
    { label: "Get a merge request", config: { resource: "mergeRequest", operation: "get" } },
    { label: "List merge requests", config: { resource: "mergeRequest", operation: "list" } },
    { label: "Update a merge request", config: { resource: "mergeRequest", operation: "update" } },
    {
      label: "Create a merge request note",
      config: { resource: "mergeRequest", operation: "createNote" },
    },
    { label: "Get a project", config: { resource: "project", operation: "get" } },
    { label: "List projects", config: { resource: "project", operation: "list" } },
    { label: "Create a branch", config: { resource: "branch", operation: "create" } },
    { label: "Get a branch", config: { resource: "branch", operation: "get" } },
    { label: "List branches", config: { resource: "branch", operation: "list" } },
    { label: "Delete a branch", config: { resource: "branch", operation: "delete" } },
  ],
  icon: "GitBranchIcon",
  iconUrl: GITLAB_ICON,
  config: gitlabConfig,
  defaultConfig: {
    resource: "issue",
    operation: "list",
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [GITLAB_TOKEN_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "issue")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = gitlabAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);
    if (request.list) {
      const items = await callGitLabList(
        access,
        request,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }
    const data = await callGitLab(access, request, options);
    return { port: "out", data: data ?? { success: true } };
  },
});
