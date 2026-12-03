// SPDX-License-Identifier: AGPL-3.0-only
import type { PinterestRequest } from "./api";
import type { PinterestConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Pinterest ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const opt = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The Pinterest API request for one operation, without the network. */
export function buildRequest(config: PinterestConfig): PinterestRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "pin.create": {
      const title = opt(config.title);
      const description = opt(config.description);
      const link = opt(config.link);
      const altText = opt(config.altText);
      return {
        method: "POST",
        path: "/pins",
        body: {
          board_id: need(config.boardId, "boardId", op),
          media_source: {
            source_type: "image_url",
            url: need(config.imageUrl, "imageUrl", op),
          },
          ...(title ? { title } : {}),
          ...(description ? { description } : {}),
          ...(link ? { link } : {}),
          ...(altText ? { alt_text: altText } : {}),
        },
      };
    }
    case "pin.get":
      return {
        method: "GET",
        path: `/pins/${id(config.pinId, "pinId", op)}`,
      };
    case "pin.delete":
      return {
        method: "DELETE",
        path: `/pins/${id(config.pinId, "pinId", op)}`,
      };
    case "board.list": {
      const bookmark = opt(config.bookmark);
      return {
        method: "GET",
        path: "/boards",
        query: {
          page_size: config.pageSize,
          ...(bookmark ? { bookmark } : {}),
        },
      };
    }
    case "board.get":
      return {
        method: "GET",
        path: `/boards/${id(config.boardId, "boardId", op)}`,
      };
    case "user.getMe":
      return {
        method: "GET",
        path: "/user_account",
      };
  }

  throw new Error(`Unknown Pinterest operation "${op}"`);
}
