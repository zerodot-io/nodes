// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { CLICKUP_CREDENTIAL, callClickUp, clickupAccess } from "./api";
import { clickupConfig } from "./config";
import { CLICKUP_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "clickup.api",
  label: "ClickUp",
  description: "Create and manage tasks, lists, folders, and spaces in ClickUp",
  category: "integration",
  app: "ClickUp",
  actions: [
    { label: "Create a task", config: { resource: "task", operation: "create" } },
    { label: "Get a task", config: { resource: "task", operation: "get" } },
    { label: "Get many tasks", config: { resource: "task", operation: "getMany" } },
    { label: "Update a task", config: { resource: "task", operation: "update" } },
    { label: "Delete a task", config: { resource: "task", operation: "delete" } },
    { label: "Get a list", config: { resource: "list", operation: "get" } },
    { label: "Get all lists", config: { resource: "list", operation: "getAll" } },
    { label: "Get all spaces", config: { resource: "space", operation: "getAll" } },
    { label: "Get all folders", config: { resource: "folder", operation: "getAll" } },
  ],
  icon: "Tick02Icon",
  iconUrl: CLICKUP_ICON,
  config: clickupConfig,
  defaultConfig: {
    resource: "task",
    operation: "create",
    archived: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [CLICKUP_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "task")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = clickupAccess(credential);
    const request = buildRequest(config);
    const data = await callClickUp(access, request, { signal, timeoutMs: config.timeoutMs });
    if (
      config.resource === "task" &&
      config.operation === "getMany" &&
      config.limit !== undefined
    ) {
      // ClickUp has no limit parameter. It returns a page of 100 tasks. Keep the first `limit`.
      if (data && Array.isArray(data.tasks)) {
        return { port: "out", data: { ...data, tasks: data.tasks.slice(0, config.limit) } };
      }
    }
    return { port: "out", data: data ?? { success: true } };
  },
});
