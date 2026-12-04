// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { CONVEX_CREDENTIAL, callConvex, convexAccess } from "./api";
import { convexConfig } from "./config";
import { CONVEX_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "convex.api",
  label: "Convex",
  description: "Run queries, mutations, and actions in Convex",
  category: "integration",
  app: "Convex",
  actions: [
    { label: "Run a query", config: { resource: "function", operation: "runQuery" } },
    { label: "Run a mutation", config: { resource: "function", operation: "runMutation" } },
    { label: "Run an action", config: { resource: "function", operation: "runAction" } },
  ],
  icon: "Database01Icon",
  iconUrl: CONVEX_ICON,
  config: convexConfig,
  defaultConfig: {
    resource: "function",
    operation: "runQuery",
    path: "",
    args: {},
    timeoutMs: 30_000,
  },
  credentialTypes: [CONVEX_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.path === "string" && config.path.trim() !== ""
      ? `${String(config.operation ?? "runQuery")}: ${config.path.trim()}`
      : typeof config.operation === "string"
        ? config.operation
        : undefined,
  async run({ config, credential, signal }) {
    const access = convexAccess(credential);
    const request = buildRequest(config);
    const data = await callConvex(access, request.kind, request.path, request.args, {
      signal,
      timeoutMs: config.timeoutMs,
    });
    return { port: "out", data };
  },
});
