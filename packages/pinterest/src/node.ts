// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callPinterest, PINTEREST_CREDENTIAL, pinterestAccess } from "./api";
import { pinterestConfig } from "./config";
import { PINTEREST_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "pinterest.api",
  label: "Pinterest",
  description: "Create pins, manage boards, and read profile data on Pinterest",
  category: "integration",
  app: "Pinterest",
  actions: [
    { label: "Create a pin", config: { resource: "pin", operation: "create" } },
    { label: "Get a pin", config: { resource: "pin", operation: "get" } },
    { label: "Delete a pin", config: { resource: "pin", operation: "delete" } },
    { label: "List boards", config: { resource: "board", operation: "list" } },
    { label: "Get a board", config: { resource: "board", operation: "get" } },
    { label: "Get current user", config: { resource: "user", operation: "getMe" } },
  ],
  icon: "PinterestIcon",
  iconUrl: PINTEREST_ICON,
  config: pinterestConfig,
  defaultConfig: {
    resource: "pin",
    operation: "create",
    pageSize: 25,
    timeoutMs: 30_000,
  },
  credentialTypes: [PINTEREST_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "pin")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = pinterestAccess(credential);
    const request = buildRequest(config);
    const data = await callPinterest(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
