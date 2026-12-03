// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callX, X_CREDENTIAL, xAccess } from "./api";
import { xConfig } from "./config";
import { X_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "x.api",
  label: "X",
  description: "Post, search, and manage content on X (formerly Twitter)",
  category: "integration",
  app: "X",
  actions: [
    { label: "Create a post", config: { resource: "post", operation: "create" } },
    { label: "Get a post", config: { resource: "post", operation: "get" } },
    { label: "Delete a post", config: { resource: "post", operation: "delete" } },
    { label: "Get a user by username", config: { resource: "user", operation: "getByUsername" } },
    { label: "Get current user", config: { resource: "user", operation: "getMe" } },
    { label: "Search recent posts", config: { resource: "search", operation: "recent" } },
  ],
  icon: "NewTwitterIcon",
  iconUrl: X_ICON,
  config: xConfig,
  defaultConfig: {
    resource: "post",
    operation: "create",
    maxResults: 10,
    timeoutMs: 30_000,
  },
  credentialTypes: [X_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "post")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = xAccess(credential);
    const request = buildRequest(config);
    const data = await callX(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
