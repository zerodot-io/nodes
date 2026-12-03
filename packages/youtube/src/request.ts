// SPDX-License-Identifier: AGPL-3.0-only
import type { YouTubeRequest } from "./api";
import type { YouTubeConfig } from "./config";

const VIDEO_PART = "snippet,statistics,contentDetails";
const CHANNEL_PART = "snippet,statistics,contentDetails";
const PLAYLIST_PART = "snippet,contentDetails";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`YouTube ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a query. It is trimmed so empty values are caught. */
const id = (value: string | undefined, name: string, operation: string): string =>
  need(value, name, operation);

/** The YouTube API request for one operation, without the network. */
export function buildRequest(config: YouTubeConfig): YouTubeRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "video.get":
      return {
        method: "GET",
        path: "/videos",
        query: {
          part: VIDEO_PART,
          id: id(config.videoId, "videoId", op),
        },
      };
    case "channel.get":
      return {
        method: "GET",
        path: "/channels",
        query: {
          part: CHANNEL_PART,
          id: id(config.channelId, "channelId", op),
        },
      };
    case "playlist.get":
      return {
        method: "GET",
        path: "/playlists",
        query: {
          part: PLAYLIST_PART,
          id: id(config.playlistId, "playlistId", op),
        },
      };
    case "playlist.listByChannel": {
      const pageToken = config.pageToken?.trim();
      return {
        method: "GET",
        path: "/playlists",
        query: {
          part: PLAYLIST_PART,
          channelId: id(config.channelId, "channelId", op),
          maxResults: config.maxResults,
          ...(pageToken ? { pageToken } : {}),
        },
      };
    }
    case "search.list": {
      const pageToken = config.pageToken?.trim();
      return {
        method: "GET",
        path: "/search",
        query: {
          part: "snippet",
          q: need(config.query, "query", op),
          type: config.type,
          maxResults: config.maxResults,
          ...(pageToken ? { pageToken } : {}),
        },
      };
    }
  }

  throw new Error(`Unknown YouTube operation "${op}"`);
}
