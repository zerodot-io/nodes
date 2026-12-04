// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["message", "template"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  message: ["sendSession", "sendTemplate"],
  template: ["list"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const SESSION_MESSAGE_TYPES = ["text", "json"] as const;

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

export const gupshupConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("message")
      .meta({
        labels: { message: "Message", template: "Template" },
        hints: {
          message: "Send a WhatsApp session or template message",
          template: "Get WhatsApp templates for an app",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("sendSession")
      .meta({
        labels: {
          sendSession: "Send Session Message",
          sendTemplate: "Send Template Message",
          list: "List Templates",
        },
        hints: {
          sendSession: "Send a session message to a user within the messaging window",
          sendTemplate: "Send an approved WhatsApp template message",
          list: "Get templates for a Gupshup app",
        },
      }),
    source: z
      .string()
      .optional()
      .meta({
        ...on({ message: ["sendSession", "sendTemplate"] }),
        description: "The sender phone number. If empty, the credential Source Phone is used",
      }),
    destination: z
      .string()
      .optional()
      .meta({
        ...on({ message: ["sendSession", "sendTemplate"] }),
        description: "The recipient phone number",
      }),
    srcName: z
      .string()
      .optional()
      .meta({
        ...on({ message: ["sendSession", "sendTemplate"] }),
        title: "App Name",
        description: "The Gupshup app name (src.name). If empty, the credential App Name is used",
      }),
    sessionMessageType: z
      .enum(SESSION_MESSAGE_TYPES)
      .default("text")
      .meta({
        ...on({ message: ["sendSession"] }),
        title: "Message Type",
        labels: { text: "Text", json: "Raw JSON" },
        hints: {
          text: "Send a simple text message",
          json: "Send a raw Gupshup message JSON object",
        },
      }),
    text: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["message"], operation: ["sendSession"], sessionMessageType: ["text"] },
        ],
        ui: "textarea",
        description: "The text message to send",
      }),
    messageJson: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["message"], operation: ["sendSession"], sessionMessageType: ["json"] },
        ],
        title: "Message JSON",
        ui: "code",
        description:
          'The raw Gupshup message object as JSON, for example {"type":"text","text":"Hello"}',
      }),
    template: z
      .string()
      .optional()
      .meta({
        ...on({ message: ["sendTemplate"] }),
        title: "Template JSON",
        ui: "code",
        description:
          'The template object as a JSON string, for example {"id":"...","params":["Ada"]}',
      }),
    appId: z
      .string()
      .optional()
      .meta({
        ...on({ template: ["list"] }),
        title: "App ID",
        description: "The Gupshup app ID. If empty, the credential App ID is used",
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

export type GupshupConfig = z.output<typeof gupshupConfig>;
