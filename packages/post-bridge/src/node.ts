// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import {
  callPostBridge,
  callPostBridgeList,
  POST_BRIDGE_CREDENTIAL,
  postBridgeAccess,
} from "./api";
import { postBridgeConfig } from "./config";
import { POST_BRIDGE_ICON } from "./icon";
import { buildRequest, listOf } from "./request";
import { uploadBinary } from "./upload";

export default defineNode({
  type: "post-bridge.api",
  label: "Post Bridge",
  description: "Publish and schedule social media posts, upload media, and read results",
  category: "integration",
  app: "Post Bridge",
  // The names of the actions of the Post Bridge node.
  actions: [
    { label: "Create a post", config: { resource: "post", operation: "create" } },
    { label: "Get many posts", config: { resource: "post", operation: "getAll" } },
    { label: "Get a post", config: { resource: "post", operation: "get" } },
    { label: "Update a post", config: { resource: "post", operation: "update" } },
    { label: "Delete a post", config: { resource: "post", operation: "delete" } },
    { label: "Upload media", config: { resource: "media", operation: "upload" } },
    {
      label: "Create a media upload URL",
      config: { resource: "media", operation: "createUploadUrl" },
    },
    { label: "Get many media", config: { resource: "media", operation: "getAll" } },
    { label: "Get a media item", config: { resource: "media", operation: "get" } },
    { label: "Delete a media item", config: { resource: "media", operation: "delete" } },
    {
      label: "Get many social accounts",
      config: { resource: "socialAccount", operation: "getAll" },
    },
    { label: "Get a social account", config: { resource: "socialAccount", operation: "get" } },
    {
      label: "Disconnect a social account",
      config: { resource: "socialAccount", operation: "disconnect" },
    },
    {
      label: "Create a connect link for a social account",
      config: { resource: "socialAccount", operation: "createConnectLink" },
    },
    {
      label: "Search Instagram audio",
      config: { resource: "socialAccount", operation: "searchInstagramAudio" },
    },
    { label: "Get many post results", config: { resource: "postResult", operation: "getAll" } },
    { label: "Get a post result", config: { resource: "postResult", operation: "get" } },
    { label: "Get many analytics records", config: { resource: "analytics", operation: "getAll" } },
    { label: "Get an analytics record", config: { resource: "analytics", operation: "get" } },
    {
      label: "Get daily analytics of a post",
      config: { resource: "analytics", operation: "getDaily" },
    },
    { label: "Sync analytics", config: { resource: "analytics", operation: "sync" } },
  ],
  icon: "Share08Icon",
  iconUrl: POST_BRIDGE_ICON,
  config: postBridgeConfig,
  defaultConfig: {
    resource: "post",
    operation: "getAll",
    scheduleMode: "now",
    updateScheduleMode: "unchanged",
    draftState: "unchanged",
    isDraft: false,
    processingEnabled: true,
    binaryPropertyName: "data",
    connectPlatform: "instagram",
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [POST_BRIDGE_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "post")}: ${config.operation}`
      : undefined,
  async run({ config, input, credential, signal }) {
    const access = postBridgeAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };

    // Upload: ask for the upload URL, then send the file to it.
    if (config.resource === "media" && config.operation === "upload") {
      const media = await uploadBinary(
        access,
        input,
        config.binaryPropertyName,
        { fileName: config.fileName, mimeType: config.mimeType },
        options,
      );
      return { port: "out", data: media };
    }

    // A post can upload the files of the input first. The new media IDs join its media.
    const uploadedMedia: string[] = [];
    if (config.resource === "post" && config.operation === "create") {
      for (const property of listOf(config.binaryPropertyNames)) {
        const media = await uploadBinary(access, input, property, {}, options);
        uploadedMedia.push(media.media_id);
      }
    }

    const request = buildRequest(config, { uploadedMedia });

    if (request.list) {
      const items = await callPostBridgeList(
        access,
        request,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const data = await callPostBridge(access, request, options);
    return { port: "out", data };
  },
});
