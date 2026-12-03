// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callYouTube, YOUTUBE_CREDENTIAL, youtubeAccess } from "./api";
import { youtubeConfig } from "./config";
import { YOUTUBE_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "youtube.api",
  label: "YouTube",
  description: "Search videos, read channel and video details, and manage playlists on YouTube",
  category: "integration",
  app: "YouTube",
  actions: [
    { label: "Get a video", config: { resource: "video", operation: "get" } },
    { label: "Get a channel", config: { resource: "channel", operation: "get" } },
    { label: "Get a playlist", config: { resource: "playlist", operation: "get" } },
    {
      label: "List playlists by channel",
      config: { resource: "playlist", operation: "listByChannel" },
    },
    { label: "Search", config: { resource: "search", operation: "list" } },
  ],
  icon: "YoutubeIcon",
  iconUrl: YOUTUBE_ICON,
  config: youtubeConfig,
  defaultConfig: {
    resource: "video",
    operation: "get",
    type: "video",
    maxResults: 10,
    timeoutMs: 30_000,
  },
  credentialTypes: [YOUTUBE_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "video")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = youtubeAccess(credential);
    const request = buildRequest(config);
    const data = await callYouTube(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
