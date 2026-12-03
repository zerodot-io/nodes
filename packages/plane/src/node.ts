// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callPlane, PLANE_CREDENTIAL, planeAccess } from "./api";
import { planeConfig } from "./config";
import { PLANE_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "plane.api",
  label: "Plane",
  description: "Create and manage projects and work items in Plane",
  category: "integration",
  app: "Plane",
  actions: [
    { label: "List projects", config: { resource: "project", operation: "list" } },
    { label: "Get a project", config: { resource: "project", operation: "get" } },
    { label: "Create an issue", config: { resource: "issue", operation: "create" } },
    { label: "Get an issue", config: { resource: "issue", operation: "get" } },
    { label: "List issues", config: { resource: "issue", operation: "list" } },
  ],
  icon: "Task01Icon",
  iconUrl: PLANE_ICON,
  config: planeConfig,
  defaultConfig: {
    resource: "issue",
    operation: "list",
    timeoutMs: 30_000,
  },
  credentialTypes: [PLANE_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "issue")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = planeAccess(credential);
    const request = buildRequest(config);
    const data = await callPlane(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
