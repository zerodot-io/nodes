// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callPenpot, PENPOT_CREDENTIAL, penpotAccess } from "./api";
import { penpotConfig } from "./config";
import { PENPOT_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "penpot.api",
  label: "Penpot",
  description: "Manage teams, projects, and files in Penpot",
  category: "integration",
  app: "Penpot",
  actions: [
    { label: "Get profile", config: { resource: "profile", operation: "getProfile" } },
    { label: "List teams", config: { resource: "team", operation: "getTeams" } },
    { label: "List projects", config: { resource: "project", operation: "getProjects" } },
    { label: "List project files", config: { resource: "file", operation: "getProjectFiles" } },
    { label: "Get file info", config: { resource: "file", operation: "getFileInfo" } },
    { label: "Create a file", config: { resource: "file", operation: "createFile" } },
    { label: "Rename a file", config: { resource: "file", operation: "renameFile" } },
    { label: "Delete a file", config: { resource: "file", operation: "deleteFile" } },
  ],
  icon: "PenTool01Icon",
  iconUrl: PENPOT_ICON,
  config: penpotConfig,
  defaultConfig: {
    resource: "profile",
    operation: "getProfile",
    isShared: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [PENPOT_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "profile")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = penpotAccess(credential);
    const request = buildRequest(config);
    const data = await callPenpot(access, request.command, request.body, {
      signal,
      timeoutMs: config.timeoutMs,
    });
    return { port: "out", data: data ?? { success: true } };
  },
});
