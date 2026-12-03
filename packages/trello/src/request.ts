// SPDX-License-Identifier: AGPL-3.0-only
import type { TrelloRequest } from "./api";
import type { TrelloConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Trello ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The Trello API request for one operation, without the network. */
export function buildRequest(config: TrelloConfig): TrelloRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "card.create": {
      const body: Record<string, unknown> = {
        idList: need(config.listId, "listId", op),
        name: need(config.name, "name", op),
      };
      const desc = optionalString(config.desc);
      const due = optionalString(config.due);
      if (desc !== undefined) body.desc = desc;
      if (due !== undefined) body.due = due;
      return {
        method: "POST",
        path: "/1/cards",
        body,
      };
    }
    case "card.get":
      return {
        method: "GET",
        path: `/1/cards/${id(config.cardId, "cardId", op)}`,
      };
    case "card.update": {
      const body: Record<string, unknown> = {};
      const name = optionalString(config.name);
      const desc = optionalString(config.desc);
      const listId = optionalString(config.listId);
      const due = optionalString(config.due);
      if (name !== undefined) body.name = name;
      if (desc !== undefined) body.desc = desc;
      if (listId !== undefined) body.idList = listId;
      if (config.closed !== undefined) body.closed = config.closed;
      if (due !== undefined) body.due = due;
      return {
        method: "PUT",
        path: `/1/cards/${id(config.cardId, "cardId", op)}`,
        body,
      };
    }
    case "card.delete":
      return {
        method: "DELETE",
        path: `/1/cards/${id(config.cardId, "cardId", op)}`,
      };
    case "list.getAll":
      return {
        method: "GET",
        path: `/1/boards/${id(config.boardId, "boardId", op)}/lists`,
        query: { filter: config.filter },
      };
    case "board.getAll": {
      const member = id(config.member, "member", op);
      return {
        method: "GET",
        path: `/1/members/${member}/boards`,
      };
    }
  }

  throw new Error(`Unknown Trello operation "${op}"`);
}
