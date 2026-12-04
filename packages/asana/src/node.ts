// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import {
  ASANA_OAUTH2_CREDENTIAL,
  ASANA_PAT_CREDENTIAL,
  asanaToken,
  callAsana,
  callAsanaList,
} from "./api";
import { asanaConfig } from "./config";
import { ASANA_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "asana.api",
  label: "Asana",
  description: "Create and manage tasks and projects in Asana",
  category: "integration",
  app: "Asana",
  actions: [
    { label: "Create a task", config: { resource: "task", operation: "create" } },
    { label: "Get a task", config: { resource: "task", operation: "get" } },
    { label: "Update a task", config: { resource: "task", operation: "update" } },
    { label: "Get many tasks", config: { resource: "task", operation: "getMany" } },
    { label: "Create a project", config: { resource: "project", operation: "create" } },
    { label: "Get a project", config: { resource: "project", operation: "get" } },
    { label: "Update a project", config: { resource: "project", operation: "update" } },
    { label: "Get many projects", config: { resource: "project", operation: "getMany" } },
    { label: "Get many workspaces", config: { resource: "workspace", operation: "getMany" } },
    { label: "Get a user", config: { resource: "user", operation: "get" } },
    { label: "Get many users", config: { resource: "user", operation: "getMany" } },
  ],
  icon: "CheckmarkSquare02Icon",
  iconUrl: ASANA_ICON,
  config: asanaConfig,
  defaultConfig: {
    authentication: "pat",
    resource: "task",
    operation: "get",
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [ASANA_PAT_CREDENTIAL, ASANA_OAUTH2_CREDENTIAL],
  credentialRules: {
    [ASANA_PAT_CREDENTIAL]: { showWhen: { authentication: ["pat"] } },
    [ASANA_OAUTH2_CREDENTIAL]: { showWhen: { authentication: ["oAuth2"] } },
  },
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "task")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = asanaToken(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (config.operation === "getMany") {
      const items = await callAsanaList(
        access,
        request,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const answer = await callAsana(access, request, options);
    const data =
      typeof answer?.data === "object" && answer.data !== null && !Array.isArray(answer.data)
        ? (answer.data as Record<string, unknown>)
        : (answer?.data ?? null);
    return { port: "out", data };
  },
});
