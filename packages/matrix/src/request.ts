// SPDX-License-Identifier: AGPL-3.0-only
import type { MatrixRequest } from "./api";
import type { MatrixConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Matrix ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const txnId = (): string => `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

const parseContent = (value: string | undefined, operation: string): Record<string, unknown> => {
  const raw = need(value, "content", operation);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Matrix ${operation} needs "content" to be valid JSON`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Matrix ${operation} needs "content" to be a JSON object`);
  }
  return parsed as Record<string, unknown>;
};

/** The Matrix API request for one operation, without the network. */
export function buildRequest(config: MatrixConfig): MatrixRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "message.send": {
      const room = id(config.roomId, "roomId", op);
      return {
        method: "PUT",
        path: `/_matrix/client/v3/rooms/${room}/send/m.room.message/${txnId()}`,
        body: {
          msgtype: optionalString(config.msgtype) ?? "m.text",
          body: need(config.text, "text", op),
        },
      };
    }
    case "event.send": {
      const room = id(config.roomId, "roomId", op);
      const eventType = id(config.eventType, "eventType", op);
      return {
        method: "PUT",
        path: `/_matrix/client/v3/rooms/${room}/send/${eventType}/${txnId()}`,
        body: parseContent(config.content, op),
      };
    }
    case "room.getState": {
      const room = id(config.roomId, "roomId", op);
      const eventType = optionalString(config.stateEventType);
      const stateKey = optionalString(config.stateKey);
      if (eventType) {
        return {
          method: "GET",
          path: `/_matrix/client/v3/rooms/${room}/state/${encodeURIComponent(eventType)}/${encodeURIComponent(stateKey ?? "")}`,
        };
      }
      if (stateKey !== undefined) {
        throw new Error(`Matrix ${op} needs "stateEventType" when "stateKey" is set`);
      }
      return {
        method: "GET",
        path: `/_matrix/client/v3/rooms/${room}/state`,
      };
    }
    case "room.join":
      return {
        method: "POST",
        path: `/_matrix/client/v3/join/${id(config.roomIdOrAlias, "roomIdOrAlias", op)}`,
        body: {},
      };
    case "room.leave":
      return {
        method: "POST",
        path: `/_matrix/client/v3/rooms/${id(config.roomId, "roomId", op)}/leave`,
        body: {},
      };
    case "room.listJoined":
      return {
        method: "GET",
        path: "/_matrix/client/v3/joined_rooms",
      };
  }

  throw new Error(`Unknown Matrix operation "${op}"`);
}
