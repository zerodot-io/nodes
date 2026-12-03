// SPDX-License-Identifier: AGPL-3.0-only
import type { SpotifyRequest } from "./api";
import type { SpotifyConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Spotify ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

/** The Spotify API request for one operation, without the network. */
export function buildRequest(config: SpotifyConfig): SpotifyRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "search.list":
      return {
        method: "GET",
        path: "/search",
        query: {
          q: need(config.query, "query", op),
          type: config.type,
          limit: config.limit,
          offset: config.offset,
        },
      };
    case "track.get":
      return {
        method: "GET",
        path: `/tracks/${id(config.trackId, "trackId", op)}`,
      };
    case "artist.get":
      return {
        method: "GET",
        path: `/artists/${id(config.artistId, "artistId", op)}`,
      };
    case "album.get":
      return {
        method: "GET",
        path: `/albums/${id(config.albumId, "albumId", op)}`,
      };
    case "playlist.get":
      return {
        method: "GET",
        path: `/playlists/${id(config.playlistId, "playlistId", op)}`,
      };
    case "user.getMe":
      return {
        method: "GET",
        path: "/me",
      };
  }

  throw new Error(`Unknown Spotify operation "${op}"`);
}
