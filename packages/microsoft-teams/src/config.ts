// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["team", "channel", "channelMessage", "chat", "chatMessage"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  team: ["listJoined"],
  channel: ["list", "get"],
  channelMessage: ["send", "reply", "list"],
  chat: ["list"],
  chatMessage: ["send", "list"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const CONTENT_TYPES = ["html", "text"] as const;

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

const onList = () => ({
  showWhen: {
    resource: ["team", "channel", "channelMessage", "chat", "chatMessage"],
    operation: ["listJoined", "list"],
  },
});

export const teamsConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("channelMessage")
      .meta({
        labels: {
          team: "Team",
          channel: "Channel",
          channelMessage: "Channel Message",
          chat: "Chat",
          chatMessage: "Chat Message",
        },
        hints: {
          team: "List teams the signed-in user has joined",
          channel: "List or get channels in a team",
          channelMessage: "Send, reply to, or list messages in a channel",
          chat: "List chats the signed-in user is part of",
          chatMessage: "Send or list messages in a chat",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("send")
      .meta({
        labels: {
          listJoined: "List Joined Teams",
          list: "List",
          get: "Get",
          send: "Send",
          reply: "Reply",
        },
        hints: {
          listJoined: "List teams the signed-in user has joined",
          list: "List items",
          get: "Get one item by ID",
          send: "Send a message",
          reply: "Reply to a message",
        },
      }),
    teamId: z
      .string()
      .optional()
      .meta({
        ...on(["channel", "channelMessage"], "list", "get", "send", "reply"),
        title: "Team ID",
        description: "The ID of the team",
        requiredWhenShown: true,
      }),
    channelId: z
      .string()
      .optional()
      .meta({
        ...onEach(["channel", "get"], ["channelMessage", "send", "reply", "list"]),
        title: "Channel ID",
        description: "The ID of the channel",
        requiredWhenShown: true,
      }),
    messageId: z
      .string()
      .optional()
      .meta({
        ...on("channelMessage", "reply"),
        title: "Message ID",
        description: "The ID of the channel message to reply to",
        requiredWhenShown: true,
      }),
    chatId: z
      .string()
      .optional()
      .meta({
        ...on("chatMessage", "send", "list"),
        title: "Chat ID",
        description: "The ID of the chat",
        requiredWhenShown: true,
      }),
    contentType: z
      .enum(CONTENT_TYPES)
      .default("html")
      .meta({
        ...on(["channelMessage", "chatMessage"], "send", "reply"),
        title: "Content Type",
        description: "The format of the message content",
        labels: { html: "HTML", text: "Text" },
      }),
    content: z
      .string()
      .optional()
      .meta({
        ...on(["channelMessage", "chatMessage"], "send", "reply"),
        title: "Content",
        description: "The message body",
        requiredWhenShown: true,
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...onList(),
        title: "Return All",
        description: "Follow pagination and return every item",
      }),
    top: z
      .number()
      .int()
      .min(1)
      .max(50)
      .default(50)
      .meta({
        ...onList(),
        title: "Limit",
        description: "Maximum number of items to return. Microsoft Graph caps message lists at 50",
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
    const op = `${config.resource}.${config.operation}`;
    const need = (value: string | undefined, path: string, name: string) => {
      if (!value?.trim()) {
        context.addIssue({
          code: "custom",
          path: [path],
          message: `${op} needs "${name}"`,
        });
      }
    };
    if (config.resource === "channel" || config.resource === "channelMessage") {
      if (["list", "get", "send", "reply"].includes(config.operation))
        need(config.teamId, "teamId", "teamId");
    }
    if (config.resource === "channel" && ["get"].includes(config.operation))
      need(config.channelId, "channelId", "channelId");
    if (config.resource === "channelMessage") {
      if (["send", "reply", "list"].includes(config.operation))
        need(config.channelId, "channelId", "channelId");
      if (config.operation === "reply") need(config.messageId, "messageId", "messageId");
      if (["send", "reply"].includes(config.operation)) need(config.content, "content", "content");
    }
    if (config.resource === "chatMessage") {
      need(config.chatId, "chatId", "chatId");
      if (config.operation === "send") need(config.content, "content", "content");
    }
  });

export type TeamsConfig = z.output<typeof teamsConfig>;
