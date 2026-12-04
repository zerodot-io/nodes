// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["subscriber", "tag", "form", "customField", "broadcast"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  subscriber: ["getAll", "get", "create", "update"],
  tag: ["getAll", "create", "tagSubscriber"],
  form: ["getAll", "addSubscriber"],
  customField: ["getAll", "create"],
  broadcast: ["getAll", "get", "create"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const SUBSCRIBER_STATES = [
  "active",
  "inactive",
  "bounced",
  "complained",
  "cancelled",
] as const;

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

const isList = on({
  subscriber: ["getAll"],
  tag: ["getAll"],
  form: ["getAll"],
  customField: ["getAll"],
  broadcast: ["getAll"],
});

export const convertkitConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("subscriber")
      .meta({
        labels: {
          subscriber: "Subscriber",
          tag: "Tag",
          form: "Form",
          customField: "Custom Field",
          broadcast: "Broadcast",
        },
        hints: {
          subscriber: "A person in Kit",
          tag: "A label you can put on subscribers",
          form: "A form that can add subscribers",
          customField: "A custom data field for subscribers",
          broadcast: "An email broadcast",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getAll")
      .meta({
        labels: {
          getAll: "Get Many",
          get: "Get",
          create: "Create",
          update: "Update",
          tagSubscriber: "Tag Subscriber",
          addSubscriber: "Add Subscriber",
        },
        hints: {
          getAll: "Get many items",
          get: "Get one item",
          create: "Create an item",
          update: "Change an item",
          tagSubscriber: "Add a tag to a subscriber",
          addSubscriber: "Add a subscriber to a form",
        },
      }),
    subscriberId: z
      .string()
      .optional()
      .meta({
        ...on({ subscriber: ["get", "update"] }),
        title: "Subscriber ID",
        description: "The ID of the subscriber",
      }),
    tagId: z
      .string()
      .optional()
      .meta({
        ...on({ tag: ["tagSubscriber"] }),
        title: "Tag ID",
        description: "The ID of the tag",
      }),
    formId: z
      .string()
      .optional()
      .meta({
        ...on({ form: ["addSubscriber"] }),
        title: "Form ID",
        description: "The ID of the form",
      }),
    broadcastId: z
      .string()
      .optional()
      .meta({
        ...on({ broadcast: ["get"] }),
        title: "Broadcast ID",
        description: "The ID of the broadcast",
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...on({
          subscriber: ["create", "update"],
          tag: ["tagSubscriber"],
          form: ["addSubscriber"],
        }),
        description: "The email address of the subscriber. Required for Update",
      }),
    firstName: z
      .string()
      .optional()
      .meta({
        ...on({
          subscriber: ["create", "update"],
          tag: ["tagSubscriber"],
          form: ["addSubscriber"],
        }),
        title: "First Name",
        description: "The first name of the subscriber",
      }),
    subscriberState: z
      .enum(SUBSCRIBER_STATES)
      .optional()
      .meta({
        ...on({ subscriber: ["update"] }),
        title: "State",
        labels: {
          active: "Active",
          inactive: "Inactive",
          bounced: "Bounced",
          complained: "Complained",
          cancelled: "Cancelled",
        },
        description: "The state of the subscriber",
      }),
    fields: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...on({
          subscriber: ["create", "update"],
          tag: ["tagSubscriber"],
          form: ["addSubscriber"],
        }),
        ui: "fields",
        title: "Custom Fields",
        description: "Custom field values. The name is the field label or key",
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on({ tag: ["create"], customField: ["create"] }),
        description: "The name of the item",
      }),
    label: z
      .string()
      .optional()
      .meta({
        ...on({ customField: ["create"] }),
        description: "The label shown for the custom field",
      }),
    key: z
      .string()
      .optional()
      .meta({
        ...on({ customField: ["create"] }),
        description: "The key of the custom field. Leave empty to let Kit create it from the label",
      }),
    subject: z
      .string()
      .optional()
      .meta({
        ...on({ broadcast: ["create"] }),
        description: "The subject of the broadcast",
      }),
    content: z
      .string()
      .optional()
      .meta({
        ...on({ broadcast: ["create"] }),
        description: "The HTML content of the broadcast",
      }),
    description: z
      .string()
      .optional()
      .meta({
        ...on({ broadcast: ["create"] }),
        description: "An internal description of the broadcast",
      }),
    emailAddress: z
      .string()
      .optional()
      .meta({
        ...on({ broadcast: ["create"] }),
        title: "Email Address",
        description: "The sender email address to use for the broadcast",
      }),
    emailTemplateId: z
      .string()
      .optional()
      .meta({
        ...on({ broadcast: ["create"] }),
        title: "Email Template ID",
        description: "The ID of the email template to use",
      }),
    public: z
      .boolean()
      .optional()
      .meta({
        ...on({ broadcast: ["create"] }),
        description: "Whether the broadcast is public in the web archive",
      }),
    publishedAt: z
      .string()
      .optional()
      .meta({
        ...on({ broadcast: ["create"] }),
        title: "Published At",
        description: "When to publish the broadcast. A date and time as ISO 8601",
      }),
    sendAt: z
      .string()
      .optional()
      .meta({
        ...on({ broadcast: ["create"] }),
        title: "Send At",
        description:
          "When to send the broadcast. A date and time as ISO 8601. Null or empty to send as draft",
      }),
    previewText: z
      .string()
      .optional()
      .meta({
        ...on({ broadcast: ["create"] }),
        title: "Preview Text",
        description: "The preview text shown in email clients",
      }),
    subscriberFilters: z
      .object({
        emailAddress: z.string().meta({
          title: "Email Address",
          description: "Only subscribers with this email address",
        }),
        state: z.enum(SUBSCRIBER_STATES).meta({
          labels: {
            active: "Active",
            inactive: "Inactive",
            bounced: "Bounced",
            complained: "Complained",
            cancelled: "Cancelled",
          },
        }),
      })
      .partial()
      .default({})
      .meta({ showWhen: { resource: ["subscriber"], operation: ["getAll"] }, title: "Filters" }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...isList,
        title: "Return All",
        description:
          "Read every item. The node stops at 5000 items in one run and does not warn when there are more",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(50)
      .meta({
        showWhen: [
          { resource: ["subscriber"], operation: ["getAll"], returnAll: [false] },
          { resource: ["tag"], operation: ["getAll"], returnAll: [false] },
          { resource: ["form"], operation: ["getAll"], returnAll: [false] },
          { resource: ["customField"], operation: ["getAll"], returnAll: [false] },
          { resource: ["broadcast"], operation: ["getAll"], returnAll: [false] },
        ],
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

export type ConvertkitConfig = z.output<typeof convertkitConfig>;
