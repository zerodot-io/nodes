// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import {
  callJira,
  callJiraList,
  callJiraTokenList,
  JIRA_API_TOKEN_CREDENTIAL,
  JIRA_OAUTH2_CREDENTIAL,
  jiraAccess,
} from "./api";
import { type JiraConfig, jiraConfig } from "./config";
import { JIRA_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "jira.api",
  label: "Jira",
  description: "Work with issues, projects, comments, and users in Jira Cloud",
  category: "integration",
  app: "Jira",
  actions: [
    { label: "Get an issue", config: { resource: "issue", operation: "get" } },
    { label: "Create an issue", config: { resource: "issue", operation: "create" } },
    { label: "Update an issue", config: { resource: "issue", operation: "update" } },
    { label: "Assign an issue", config: { resource: "issue", operation: "assign" } },
    {
      label: "Get issue transitions",
      config: { resource: "issue", operation: "getTransitions" },
    },
    { label: "Transition an issue", config: { resource: "issue", operation: "transition" } },
    { label: "Search issues", config: { resource: "issue", operation: "search" } },
    { label: "Add a comment to an issue", config: { resource: "issueComment", operation: "add" } },
    {
      label: "Get comments of an issue",
      config: { resource: "issueComment", operation: "getAll" },
    },
    { label: "Get a project", config: { resource: "project", operation: "get" } },
    { label: "Get many projects", config: { resource: "project", operation: "getAll" } },
    { label: "Search users", config: { resource: "user", operation: "search" } },
    { label: "Get the current user", config: { resource: "user", operation: "getCurrent" } },
    { label: "Get myself", config: { resource: "myself", operation: "get" } },
  ],
  icon: "Bug01Icon",
  iconUrl: JIRA_ICON,
  config: jiraConfig,
  defaultConfig: {
    authentication: "apiToken",
    resource: "issue",
    operation: "get",
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [JIRA_API_TOKEN_CREDENTIAL, JIRA_OAUTH2_CREDENTIAL],
  credentialRules: {
    [JIRA_API_TOKEN_CREDENTIAL]: { showWhen: { authentication: ["apiToken"] } },
    [JIRA_OAUTH2_CREDENTIAL]: { showWhen: { authentication: ["oAuth2"] } },
  },
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "issue")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = jiraAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config as JiraConfig);

    if (request.list) {
      const limit = config.returnAll ? null : config.limit;
      const items = request.pageToken
        ? await callJiraTokenList(access, request, limit, options)
        : await callJiraList(access, request, limit, options);
      return { port: "out", data: items };
    }

    const data = await callJira(access, request, options);
    if (data === null) return { port: "out", data: { success: true } };
    return { port: "out", data };
  },
});
