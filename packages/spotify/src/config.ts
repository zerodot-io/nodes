// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["search", "track", "artist", "album", "playlist", "user"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  search: ["list"],
  track: ["get"],
  artist: ["get"],
  album: ["get"],
  playlist: ["get"],
  user: ["getMe"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const spotifyConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("search")
      .meta({
        labels: {
          search: "Search",
          track: "Track",
          artist: "Artist",
          album: "Album",
          playlist: "Playlist",
          user: "User",
        },
        hints: {
          search: "Search tracks, artists, albums, or playlists",
          track: "Get a track",
          artist: "Get an artist",
          album: "Get an album",
          playlist: "Get a playlist",
          user: "Get the current user profile",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          get: "Get",
          getMe: "Get Current User",
        },
        hints: {
          list: "Search the Spotify catalog",
          get: "Get one item by ID",
          getMe: "Get the authenticated user's profile",
        },
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on("search", "list"),
        title: "Query",
        description: "The search query. Spotify search keywords and field filters are supported",
        requiredWhenShown: true,
      }),
    type: z
      .enum(["track", "artist", "album", "playlist"])
      .default("track")
      .meta({
        ...on("search", "list"),
        title: "Type",
        description: "The type of item to search for",
        labels: {
          track: "Track",
          artist: "Artist",
          album: "Album",
          playlist: "Playlist",
        },
      }),
    trackId: z
      .string()
      .optional()
      .meta({
        ...on("track", "get"),
        title: "Track ID",
        description: "The Spotify ID of the track",
        requiredWhenShown: true,
      }),
    artistId: z
      .string()
      .optional()
      .meta({
        ...on("artist", "get"),
        title: "Artist ID",
        description: "The Spotify ID of the artist",
        requiredWhenShown: true,
      }),
    albumId: z
      .string()
      .optional()
      .meta({
        ...on("album", "get"),
        title: "Album ID",
        description: "The Spotify ID of the album",
        requiredWhenShown: true,
      }),
    playlistId: z
      .string()
      .optional()
      .meta({
        ...on("playlist", "get"),
        title: "Playlist ID",
        description: "The Spotify ID of the playlist",
        requiredWhenShown: true,
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .default(20)
      .meta({
        ...on("search", "list"),
        title: "Limit",
        description: "Number of results per page (1-50)",
      }),
    offset: z
      .number()
      .int()
      .min(0)
      .default(0)
      .meta({
        ...on("search", "list"),
        title: "Offset",
        description: "Index of the first result to return",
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

export type SpotifyConfig = z.output<typeof spotifyConfig>;
