// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callImmich, IMMICH_CREDENTIAL, immichAccess } from "./api";
import { immichConfig } from "./config";
import { IMMICH_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "immich.api",
  label: "Immich",
  description: "Manage assets, albums, and users in Immich",
  category: "integration",
  app: "Immich",
  actions: [
    { label: "Get an asset", config: { resource: "asset", operation: "get" } },
    { label: "Get all assets", config: { resource: "asset", operation: "getAll" } },
    { label: "Search assets", config: { resource: "asset", operation: "search" } },
    { label: "Get all albums", config: { resource: "album", operation: "getAll" } },
    { label: "Get an album", config: { resource: "album", operation: "get" } },
    { label: "Get current user", config: { resource: "user", operation: "getMe" } },
  ],
  icon: "Image01Icon",
  iconUrl: IMMICH_ICON,
  config: immichConfig,
  defaultConfig: {
    resource: "asset",
    operation: "getAll",
    size: 25,
    page: 1,
    timeoutMs: 30_000,
  },
  credentialTypes: [IMMICH_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "asset")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = immichAccess(credential);
    const request = buildRequest(config);
    const data = await callImmich(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
