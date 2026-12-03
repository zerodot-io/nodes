// SPDX-License-Identifier: AGPL-3.0-only
import type { ImmichRequest } from "./api";
import type { ImmichConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Immich ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

/** The Immich API request for one operation, without the network. */
export function buildRequest(config: ImmichConfig): ImmichRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "asset.get":
      return {
        method: "GET",
        path: `/api/assets/${id(config.assetId, "assetId", op)}`,
      };
    case "asset.getAll":
      return {
        method: "POST",
        path: "/api/search/metadata",
        body: { size: config.size, page: config.page },
      };
    case "asset.search":
      return {
        method: "POST",
        path: "/api/search/smart",
        body: { query: need(config.query, "query", op), size: config.size, page: config.page },
      };
    case "album.getAll":
      return {
        method: "GET",
        path: "/api/albums",
      };
    case "album.get":
      return {
        method: "GET",
        path: `/api/albums/${id(config.albumId, "albumId", op)}`,
      };
    case "user.getMe":
      return {
        method: "GET",
        path: "/api/users/me",
      };
  }

  throw new Error(`Unknown Immich operation "${op}"`);
}
