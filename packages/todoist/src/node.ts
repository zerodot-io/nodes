// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callTodoist, TODOIST_CREDENTIAL, todoistAccess } from "./api";
import { todoistConfig } from "./config";
import { TODOIST_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "todoist.api",
  label: "Todoist",
  description: "Create and manage tasks, projects, sections, labels, and comments in Todoist",
  category: "integration",
  app: "Todoist",
  actions: [
    { label: "Create a task", config: { resource: "task", operation: "create" } },
    { label: "List tasks", config: { resource: "task", operation: "getMany" } },
    { label: "Get a task", config: { resource: "task", operation: "get" } },
    { label: "Update a task", config: { resource: "task", operation: "update" } },
    { label: "Close a task", config: { resource: "task", operation: "close" } },
    { label: "Create a project", config: { resource: "project", operation: "create" } },
    { label: "List projects", config: { resource: "project", operation: "getMany" } },
  ],
  icon: "CheckmarkCircle02Icon",
  iconUrl: TODOIST_ICON,
  config: todoistConfig,
  defaultConfig: {
    resource: "task",
    operation: "getMany",
    timeoutMs: 30_000,
  },
  credentialTypes: [TODOIST_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "task")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = todoistAccess(credential);
    const request = buildRequest(config);
    const data = await callTodoist(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
