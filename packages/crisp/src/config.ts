// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["conversation", "message", "people"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  conversation: ["list", "create", "get", "changeState"],
  message: ["send", "getMessages"],
  people: ["getProfile", "createProfile", "updateProfile", "listProfiles"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const crispConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("conversation")
      .meta({
        labels: {
          conversation: "Conversation",
          message: "Message",
          people: "People",
        },
        hints: {
          conversation: "List, create, get, or change the state of conversations",
          message: "Send messages or get messages in a conversation",
          people: "Get, create, update, or list people profiles",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          create: "Create",
          get: "Get",
          changeState: "Change State",
          send: "Send",
          getMessages: "Get Messages",
          getProfile: "Get Profile",
          createProfile: "Create Profile",
          updateProfile: "Update Profile",
          listProfiles: "List Profiles",
        },
        hints: {
          list: "List items",
          create: "Create a new item",
          get: "Get one item",
          changeState: "Change the conversation state",
          send: "Send a message",
          getMessages: "Get messages in a conversation",
          getProfile: "Get a people profile",
          createProfile: "Create a people profile",
          updateProfile: "Update a people profile",
          listProfiles: "List people profiles",
        },
      }),
    websiteId: z.string().optional().meta({
      title: "Website ID",
      description: "Crisp website ID. If empty, the website ID from the credential is used",
    }),
    sessionId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["conversation"], operation: ["get", "changeState"] },
          { resource: ["message"], operation: ["send", "getMessages"] },
        ],
        title: "Session ID",
        description: "The Crisp conversation session ID",
        requiredWhenShown: true,
      }),
    peopleId: z
      .string()
      .optional()
      .meta({
        ...on("people", "getProfile", "updateProfile"),
        title: "People ID",
        description: "The Crisp people profile ID",
        requiredWhenShown: true,
      }),
    pageNumber: z
      .number()
      .int()
      .min(1)
      .default(1)
      .meta({
        showWhen: [
          { resource: ["conversation"], operation: ["list"] },
          { resource: ["people"], operation: ["listProfiles"] },
        ],
        title: "Page Number",
        description: "Page number of results to return, starting at 1",
      }),
    state: z
      .enum(["pending", "unresolved", "resolved"])
      .optional()
      .meta({
        ...on("conversation", "changeState"),
        title: "State",
        description: "The new conversation state",
        labels: {
          pending: "Pending",
          unresolved: "Unresolved",
          resolved: "Resolved",
        },
        requiredWhenShown: true,
      }),
    messageType: z
      .enum([
        "text",
        "note",
        "file",
        "animation",
        "audio",
        "picker",
        "field",
        "event",
        "frame",
        "identity",
      ])
      .default("text")
      .meta({
        ...on("message", "send"),
        title: "Message Type",
        description: "The type of message to send",
        labels: {
          text: "Text",
          note: "Note",
          file: "File",
          animation: "Animation",
          audio: "Audio",
          picker: "Picker",
          field: "Field",
          event: "Event",
          frame: "Frame",
          identity: "Identity",
        },
      }),
    from: z
      .enum(["user", "operator"])
      .default("operator")
      .meta({
        ...on("message", "send"),
        title: "From",
        description: "Who is sending the message",
        labels: {
          user: "User",
          operator: "Operator",
        },
      }),
    origin: z
      .enum(["chat", "email", "urn"])
      .default("chat")
      .meta({
        ...on("message", "send"),
        title: "Origin",
        description: "The message origin channel",
        labels: {
          chat: "Chat",
          email: "Email",
          urn: "URN",
        },
      }),
    content: z
      .string()
      .optional()
      .meta({
        ...on("message", "send"),
        ui: "textarea",
        title: "Content",
        description: "The message content",
        requiredWhenShown: true,
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...on("people", "createProfile", "updateProfile"),
        title: "Email",
        description: "The person's email address",
      }),
    nickname: z
      .string()
      .optional()
      .meta({
        ...on("people", "createProfile", "updateProfile"),
        title: "Nickname",
        description: "The person's nickname",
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

    const needsSession =
      (config.resource === "conversation" && ["get", "changeState"].includes(config.operation)) ||
      (config.resource === "message" && ["send", "getMessages"].includes(config.operation));
    if (needsSession && !config.sessionId?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["sessionId"],
        message: `"${config.resource}.${config.operation}" needs a session ID`,
      });
    }

    const needsPeople =
      config.resource === "people" && ["getProfile", "updateProfile"].includes(config.operation);
    if (needsPeople && !config.peopleId?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["peopleId"],
        message: `"${config.resource}.${config.operation}" needs a people ID`,
      });
    }

    if (config.resource === "conversation" && config.operation === "changeState") {
      if (!config.state) {
        context.addIssue({
          code: "custom",
          path: ["state"],
          message: "Conversation changeState needs a state",
        });
      }
    }

    if (config.resource === "message" && config.operation === "send") {
      if (!config.content?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["content"],
          message: "Message send needs content",
        });
      }
    }
  });

export type CrispConfig = z.output<typeof crispConfig>;
