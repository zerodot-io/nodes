// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["video", "channel", "playlist", "search"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  video: ["get"],
  channel: ["get"],
  playlist: ["get", "listByChannel"],
  search: ["list"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];
const SEARCH_TYPES = ["video", "channel", "playlist"] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

/** Show a field for each pair of a resource and its operations. */
const onEach = (...rules: [Resource, ...string[]][]) => ({
  showWhen: rules.map(([resource, ...operation]) => ({ resource: [resource], operation })),
});

export const youtubeConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("video")
      .meta({
        labels: {
          video: "Video",
          channel: "Channel",
          playlist: "Playlist",
          search: "Search",
        },
        hints: {
          video: "Get video details",
          channel: "Get channel details",
          playlist: "Get or list playlists",
          search: "Search videos, channels, or playlists",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("get")
      .meta({
        labels: {
          get: "Get",
          list: "List",
          listByChannel: "List by Channel",
        },
        hints: {
          get: "Get one item by ID",
          list: "List items",
          listByChannel: "List playlists for a channel",
        },
      }),
    videoId: z
      .string()
      .optional()
      .meta({
        ...on("video", "get"),
        title: "Video ID",
        description: "The YouTube video ID",
        requiredWhenShown: true,
      }),
    channelId: z
      .string()
      .optional()
      .meta({
        ...onEach(["channel", "get"], ["playlist", "listByChannel"]),
        title: "Channel ID",
        description:
          "The YouTube channel ID. Required for channel get and playlist list by channel",
      }),
    playlistId: z
      .string()
      .optional()
      .meta({
        ...on("playlist", "get"),
        title: "Playlist ID",
        description: "The YouTube playlist ID",
        requiredWhenShown: true,
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on("search", "list"),
        title: "Query",
        description: "The search query",
        requiredWhenShown: true,
      }),
    type: z
      .enum(SEARCH_TYPES)
      .default("video")
      .meta({
        ...on("search", "list"),
        labels: {
          video: "Video",
          channel: "Channel",
          playlist: "Playlist",
        },
        title: "Type",
        description: "The type of resource to search for",
      }),
    maxResults: z
      .number()
      .int()
      .min(1)
      .max(50)
      .default(10)
      .meta({
        ...onEach(["search", "list"], ["playlist", "listByChannel"]),
        title: "Max Results",
        description: "Number of results per page (1-50)",
      }),
    pageToken: z
      .string()
      .optional()
      .meta({
        ...onEach(["search", "list"], ["playlist", "listByChannel"]),
        title: "Page Token",
        description: "Pagination token from a previous response",
      }),
    timeoutMs: z.number().int().min(1).max(300_000).default(30_000),
  })
  .superRefine((config, context) => {
    const operations: readonly string[] = OPERATIONS_OF[config.resource];
    if (!operations.includes(config.operation)) {
      context.addIssue({
        code: "custom",
        path: ["operation"],
        message: `"${config.operation}" is not an operation of "${config.resource}"`,
      });
    }
  });

export type YouTubeConfig = z.output<typeof youtubeConfig>;
