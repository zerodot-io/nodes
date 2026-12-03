// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callSpotify, SPOTIFY_CREDENTIAL, spotifyAccess } from "./api";
import { spotifyConfig } from "./config";
import { SPOTIFY_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "spotify.api",
  label: "Spotify",
  description: "Search tracks, artists, albums, and playlists on Spotify",
  category: "integration",
  app: "Spotify",
  actions: [
    { label: "Search Spotify", config: { resource: "search", operation: "list" } },
    { label: "Get a track", config: { resource: "track", operation: "get" } },
    { label: "Get an artist", config: { resource: "artist", operation: "get" } },
    { label: "Get an album", config: { resource: "album", operation: "get" } },
    { label: "Get a playlist", config: { resource: "playlist", operation: "get" } },
    { label: "Get current user", config: { resource: "user", operation: "getMe" } },
  ],
  icon: "SpotifyIcon",
  iconUrl: SPOTIFY_ICON,
  config: spotifyConfig,
  defaultConfig: {
    resource: "search",
    operation: "list",
    type: "track",
    limit: 20,
    offset: 0,
    timeoutMs: 30_000,
  },
  credentialTypes: [SPOTIFY_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "search")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = spotifyAccess(credential);
    const request = buildRequest(config);
    const data = await callSpotify(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
