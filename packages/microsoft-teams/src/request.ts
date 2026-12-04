// SPDX-License-Identifier: AGPL-3.0-only
import type { GraphRequest } from "./api";
import type { TeamsConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Microsoft Teams ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path segment. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const messageBody = (config: TeamsConfig) => ({
  body: {
    contentType: config.contentType,
    content: need(config.content, "content", `${config.resource}.${config.operation}`),
  },
});

export const isListOperation = (config: TeamsConfig): boolean =>
  config.operation === "list" || config.operation === "listJoined";

/** The Microsoft Graph request for one operation, without the network. */
export function buildRequest(config: TeamsConfig): GraphRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "team.listJoined":
      return {
        method: "GET",
        // Graph does not take OData query parameters here. The limit is applied to the result.
        path: "/me/joinedTeams",
        action: "list joined teams",
      };
    case "channel.list":
      return {
        method: "GET",
        // Graph takes only $filter and $select here. The limit is applied to the result.
        path: `/teams/${id(config.teamId, "teamId", op)}/channels`,
        action: "list channels",
      };
    case "channel.get":
      return {
        method: "GET",
        path: `/teams/${id(config.teamId, "teamId", op)}/channels/${id(config.channelId, "channelId", op)}`,
        action: "get a channel",
      };
    case "channelMessage.send":
      return {
        method: "POST",
        path: `/teams/${id(config.teamId, "teamId", op)}/channels/${id(config.channelId, "channelId", op)}/messages`,
        body: messageBody(config),
        action: "send a channel message",
      };
    case "channelMessage.reply":
      return {
        method: "POST",
        path: `/teams/${id(config.teamId, "teamId", op)}/channels/${id(config.channelId, "channelId", op)}/messages/${id(config.messageId, "messageId", op)}/replies`,
        body: messageBody(config),
        action: "reply to a channel message",
      };
    case "channelMessage.list":
      return {
        method: "GET",
        path: `/teams/${id(config.teamId, "teamId", op)}/channels/${id(config.channelId, "channelId", op)}/messages`,
        query: { $top: config.top },
        action: "list channel messages",
      };
    case "chat.list":
      return {
        method: "GET",
        path: "/me/chats",
        query: { $top: config.top },
        action: "list chats",
      };
    case "chatMessage.send":
      return {
        method: "POST",
        path: `/chats/${id(config.chatId, "chatId", op)}/messages`,
        body: messageBody(config),
        action: "send a chat message",
      };
    case "chatMessage.list":
      return {
        method: "GET",
        path: `/chats/${id(config.chatId, "chatId", op)}/messages`,
        query: { $top: config.top },
        action: "list chat messages",
      };
  }

  throw new Error(`Unknown Microsoft Teams operation "${op}"`);
}
