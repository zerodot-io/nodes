// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { CLOUDINARY_CREDENTIAL, callCloudinary, cloudinaryAccess } from "./api";
import { cloudinaryConfig } from "./config";
import { CLOUDINARY_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "cloudinary.asset",
  label: "Cloudinary",
  description: "Upload and manage assets in Cloudinary",
  category: "integration",
  app: "Cloudinary",
  actions: [
    { label: "Upload an asset", config: { resource: "asset", operation: "upload" } },
    { label: "Get an asset", config: { resource: "asset", operation: "get" } },
    { label: "List assets", config: { resource: "asset", operation: "list" } },
    { label: "Destroy an asset", config: { resource: "asset", operation: "destroy" } },
  ],
  icon: "CloudUploadIcon",
  iconUrl: CLOUDINARY_ICON,
  config: cloudinaryConfig,
  defaultConfig: {
    resource: "asset",
    operation: "upload",
    resourceType: "image",
    deliveryType: "upload",
    overwrite: false,
    invalidate: false,
    maxResults: 10,
    timeoutMs: 30_000,
  },
  credentialTypes: [CLOUDINARY_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "asset")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = cloudinaryAccess(credential);
    const request = buildRequest(config);
    const data = await callCloudinary(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
