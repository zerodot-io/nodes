// SPDX-License-Identifier: AGPL-3.0-only
import type { GotifyRequest } from "./api";
import type { GotifyConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Gotify ${operation} needs "${name}"`);
  return trimmed;
};

const needNumber = (value: number | undefined, name: string, operation: string): number => {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error(`Gotify ${operation} needs "${name}"`);
  }
  return value;
};

/** The Gotify API request for one operation, without the network. */
export function buildRequest(config: GotifyConfig): GotifyRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "message.create": {
      const title = config.title?.trim();
      return {
        method: "POST",
        path: "/message",
        auth: "app",
        body: {
          message: need(config.message, "message", op),
          ...(title ? { title } : {}),
          priority: config.priority,
          ...(config.extras ? { extras: config.extras } : {}),
        },
      };
    }
    case "message.getAll": {
      const query: Record<string, number> = {};
      if (config.limit !== undefined) query.limit = config.limit;
      if (config.since !== undefined) query.since = config.since;
      return {
        method: "GET",
        path: "/message",
        auth: "client",
        ...(Object.keys(query).length > 0 ? { query } : {}),
      };
    }
    case "message.delete":
      return {
        method: "DELETE",
        path: `/message/${needNumber(config.messageId, "messageId", op)}`,
        auth: "client",
      };
    case "application.getAll":
      return {
        method: "GET",
        path: "/application",
        auth: "client",
      };
  }

  throw new Error(`Unknown Gotify operation "${op}"`);
}
