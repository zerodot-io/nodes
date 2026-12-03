// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callGitea, GITEA_CREDENTIAL, giteaAccess } from "./api";
import { giteaConfig } from "./config";
import { GITEA_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "gitea.api",
  label: "Gitea",
  description: "Create and manage issues and repositories in Gitea",
  category: "integration",
  app: "Gitea",
  actions: [
    { label: "Create an issue", config: { resource: "issue", operation: "create" } },
    { label: "Get an issue", config: { resource: "issue", operation: "get" } },
    { label: "List issues", config: { resource: "issue", operation: "list" } },
    { label: "Create a repository", config: { resource: "repository", operation: "create" } },
    { label: "Get a repository", config: { resource: "repository", operation: "get" } },
    {
      label: "List repositories",
      config: { resource: "repository", operation: "list", repoScope: "authenticated" },
    },
  ],
  icon: "GitBranchIcon",
  iconUrl: GITEA_ICON,
  config: giteaConfig,
  defaultConfig: {
    resource: "issue",
    operation: "list",
    state: "open",
    repoScope: "authenticated",
    private: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [GITEA_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "issue")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = giteaAccess(credential);
    const request = buildRequest(config);
    const data = await callGitea(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
