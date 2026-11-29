// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callPostiz, POSTIZ_CREDENTIAL, postizAccess } from "./api";
import { postizConfig } from "./config";
import { POSTIZ_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "postiz.api",
  label: "Postiz",
  description:
    "Create, schedule, and delete social media posts, manage channels, upload media, and read analytics with Postiz",
  category: "integration",
  app: "Postiz",
  // The names of the actions of the Postiz node.
  actions: [
    { label: "Create a post", config: { resource: "post", operation: "create" } },
    { label: "Get many posts", config: { resource: "post", operation: "getAll" } },
    { label: "Delete a post", config: { resource: "post", operation: "delete" } },
    {
      label: "Delete the posts of a group",
      config: { resource: "post", operation: "deleteByGroup" },
    },
    {
      label: "Get missing content of a post",
      config: { resource: "post", operation: "getMissingContent" },
    },
    {
      label: "Update the release ID of a post",
      config: { resource: "post", operation: "updateReleaseId" },
    },
    {
      label: "Change the status of a post",
      config: { resource: "post", operation: "changeStatus" },
    },
    {
      label: "Update the settings of a post",
      config: { resource: "post", operation: "updateSettings" },
    },
    {
      label: "Update the attachments of a post",
      config: { resource: "post", operation: "updateAttachments" },
    },
    { label: "Get many channels", config: { resource: "channel", operation: "getAll" } },
    { label: "Delete a channel", config: { resource: "channel", operation: "delete" } },
    {
      label: "Get the OAuth URL of a channel",
      config: { resource: "channel", operation: "getOAuthUrl" },
    },
    {
      label: "Create a connect link for a channel",
      config: { resource: "channel", operation: "createConnectLink" },
    },
    {
      label: "Get the settings and tools of a channel",
      config: { resource: "channel", operation: "getSettings" },
    },
    {
      label: "Trigger a tool of a channel",
      config: { resource: "channel", operation: "triggerTool" },
    },
    {
      label: "Check the connection",
      config: { resource: "channel", operation: "checkConnection" },
    },
    {
      label: "Get the connected account",
      config: { resource: "channel", operation: "getAccount" },
    },
    {
      label: "Find a free slot of a channel",
      config: { resource: "channel", operation: "findSlot" },
    },
    { label: "Get many groups", config: { resource: "group", operation: "getAll" } },
    {
      label: "Get the analytics of a channel",
      config: { resource: "analytics", operation: "getPlatform" },
    },
    {
      label: "Get the analytics of a post",
      config: { resource: "analytics", operation: "getPost" },
    },
    { label: "Get many notifications", config: { resource: "notification", operation: "getAll" } },
    { label: "Upload a file", config: { resource: "media", operation: "uploadFile" } },
    {
      label: "Upload a file from a URL",
      config: { resource: "media", operation: "uploadFromUrl" },
    },
    {
      label: "Get the status of a media file",
      config: { resource: "media", operation: "getStatus" },
    },
    { label: "Get many media files", config: { resource: "media", operation: "getAll" } },
    { label: "Generate a video", config: { resource: "video", operation: "generate" } },
    { label: "Run a video function", config: { resource: "video", operation: "runFunction" } },
    { label: "Start a clipping", config: { resource: "clipping", operation: "create" } },
    { label: "Get a clipping", config: { resource: "clipping", operation: "get" } },
    { label: "Get many clippings", config: { resource: "clipping", operation: "getAll" } },
  ],
  icon: "Share2Icon",
  iconUrl: POSTIZ_ICON,
  config: postizConfig,
  defaultConfig: {
    resource: "post",
    operation: "create",
    type: "now",
    shortLink: false,
    status: "schedule",
    lookbackDays: 7,
    page: 1,
    binaryProperty: "data",
    adjust: false,
    videoType: "image-text-slides",
    output: "vertical",
    clipCount: 5,
    clipFit: "blur",
    timeoutMs: 30_000,
  },
  credentialTypes: [POSTIZ_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "post")}: ${config.operation}`
      : undefined,
  async run({ config, input, credential, signal }) {
    const access = postizAccess(credential);
    const request = buildRequest(config, input);
    const data = await callPostiz(access, request, { signal, timeoutMs: config.timeoutMs });
    // A delete can answer with no body.
    return { port: "out", data: data ?? { success: true } };
  },
});
