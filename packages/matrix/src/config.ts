// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["message", "event", "room"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  message: ["send"],
  event: ["send"],
  room: ["getState", "join", "leave", "listJoined"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const matrixConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("message")
      .meta({
        labels: {
          message: "Message",
          event: "Event",
          room: "Room",
        },
        hints: {
          message: "Send a room message",
          event: "Send a room event",
          room: "Join, leave, inspect, or list rooms",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("send")
      .meta({
        labels: {
          send: "Send",
          getState: "Get State",
          join: "Join",
          leave: "Leave",
          listJoined: "List Joined",
        },
        hints: {
          send: "Send a message or event to a room",
          getState: "Get room state events",
          join: "Join a room",
          leave: "Leave a room",
          listJoined: "List joined rooms",
        },
      }),
    roomId: z
      .string()
      .optional()
      .meta({
        ...on(["message", "event", "room"], "send", "getState", "leave"),
        title: "Room ID",
        description: "The Matrix room ID, for example !room:example.com",
        requiredWhenShown: true,
      }),
    roomIdOrAlias: z
      .string()
      .optional()
      .meta({
        ...on("room", "join"),
        title: "Room ID or Alias",
        description:
          "The room ID or alias to join, for example !room:example.com or #room:example.com",
        requiredWhenShown: true,
      }),
    text: z
      .string()
      .optional()
      .meta({
        ...on("message", "send"),
        ui: "textarea",
        title: "Text",
        description: "The message text",
        requiredWhenShown: true,
      }),
    msgtype: z
      .string()
      .default("m.text")
      .meta({
        ...on("message", "send"),
        title: "Message Type",
        description: 'The Matrix message type, for example "m.text" or "m.notice"',
      }),
    eventType: z
      .string()
      .optional()
      .meta({
        ...on("event", "send"),
        title: "Event Type",
        description: 'The event type, for example "m.room.message"',
        requiredWhenShown: true,
      }),
    stateEventType: z
      .string()
      .optional()
      .meta({
        ...on("room", "getState"),
        title: "State Event Type",
        description: "Optional event type to filter state. Leave empty to get all state events",
      }),
    stateKey: z
      .string()
      .optional()
      .meta({
        ...on("room", "getState"),
        title: "State Key",
        description: "Optional state key. Requires a state event type",
      }),
    content: z
      .string()
      .optional()
      .meta({
        ...on("event", "send"),
        ui: "textarea",
        title: "Content (JSON)",
        description: "The event content as a JSON object",
        requiredWhenShown: true,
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
    if (config.resource === "message" && config.operation === "send" && !config.text?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["text"],
        message: "Message send needs text",
      });
    }
    if (config.resource === "event" && config.operation === "send") {
      if (!config.eventType?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["eventType"],
          message: "Event send needs an event type",
        });
      }
      if (!config.content?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["content"],
          message: "Event send needs content JSON",
        });
      } else {
        try {
          const parsed = JSON.parse(config.content);
          if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
            context.addIssue({
              code: "custom",
              path: ["content"],
              message: "Event content must be a JSON object",
            });
          }
        } catch {
          context.addIssue({
            code: "custom",
            path: ["content"],
            message: "Event content must be valid JSON",
          });
        }
      }
    }
  });

export type MatrixConfig = z.output<typeof matrixConfig>;
