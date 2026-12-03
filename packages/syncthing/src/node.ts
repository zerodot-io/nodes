// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callSyncthing, SYNCTHING_CREDENTIAL, syncthingAccess } from "./api";
import { syncthingConfig } from "./config";
import { SYNCTHING_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "syncthing.api",
  label: "Syncthing",
  description: "Monitor and manage Syncthing folders, devices, and system status",
  category: "integration",
  app: "Syncthing",
  actions: [
    { label: "Get system status", config: { resource: "system", operation: "status" } },
    { label: "List folders", config: { resource: "folder", operation: "list" } },
    { label: "Get a folder", config: { resource: "folder", operation: "get" } },
    { label: "Rescan a folder", config: { resource: "folder", operation: "rescan" } },
    { label: "List devices", config: { resource: "device", operation: "list" } },
    { label: "Get a device", config: { resource: "device", operation: "get" } },
  ],
  icon: "FolderSyncIcon",
  iconUrl: SYNCTHING_ICON,
  config: syncthingConfig,
  defaultConfig: {
    resource: "system",
    operation: "status",
    timeoutMs: 30_000,
  },
  credentialTypes: [SYNCTHING_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "system")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = syncthingAccess(credential);
    const request = buildRequest(config);
    const data = await callSyncthing(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
