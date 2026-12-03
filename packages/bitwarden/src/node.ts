// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { BITWARDEN_CREDENTIAL, bitwardenAccess, callBitwarden } from "./api";
import { bitwardenConfig } from "./config";
import { BITWARDEN_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "bitwarden.api",
  label: "Bitwarden",
  description: "Manage collections, members, groups, and organization events in Bitwarden",
  category: "integration",
  app: "Bitwarden",
  actions: [
    { label: "List collections", config: { resource: "collection", operation: "list" } },
    { label: "Get a collection", config: { resource: "collection", operation: "get" } },
    { label: "List members", config: { resource: "member", operation: "list" } },
    { label: "List groups", config: { resource: "group", operation: "list" } },
    { label: "List organization events", config: { resource: "event", operation: "list" } },
  ],
  icon: "Shield01Icon",
  iconUrl: BITWARDEN_ICON,
  config: bitwardenConfig,
  defaultConfig: {
    resource: "collection",
    operation: "list",
    timeoutMs: 30_000,
  },
  credentialTypes: [BITWARDEN_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "collection")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = bitwardenAccess(credential);
    const request = buildRequest(config);
    const data = await callBitwarden(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
