// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["contact", "deal", "account", "tag", "list"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  contact: ["create", "sync", "get", "getMany", "update", "delete"],
  deal: ["create", "get", "getMany", "update", "delete"],
  account: ["create", "get", "getMany", "update", "delete"],
  tag: ["create", "getMany", "addToContact", "removeFromContact"],
  list: ["getMany", "get", "addContact", "updateContactStatus"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const CONTACT_STATUSES = ["-1", "0", "1", "2", "3"] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

const isList = {
  showWhen: [
    { resource: ["contact"], operation: ["getMany"] },
    { resource: ["deal"], operation: ["getMany"] },
    { resource: ["account"], operation: ["getMany"] },
    { resource: ["tag"], operation: ["getMany"] },
    { resource: ["list"], operation: ["getMany"] },
  ],
};

const listCondition = (resource: Resource) => ({
  resource: [resource],
  operation: ["getMany"],
  returnAll: [false],
});

const customFields = z.record(z.string(), z.unknown()).meta({
  ui: "fields",
  title: "Custom Fields",
  description:
    "Additional fields to send on the resource. Keys are ActiveCampaign field names or IDs as expected by the API.",
});

export const activecampaignConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("contact")
      .meta({
        labels: {
          contact: "Contact",
          deal: "Deal",
          account: "Account",
          tag: "Tag",
          list: "List",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("sync")
      .meta({
        labels: {
          create: "Create",
          sync: "Sync/Upsert",
          get: "Get",
          getMany: "Get Many",
          update: "Update",
          delete: "Delete",
          addToContact: "Add to Contact",
          removeFromContact: "Remove from Contact",
          addContact: "Add Contact",
          updateContactStatus: "Update Contact Status",
        },
        hints: {
          sync: "Create a contact, or update the contact if it exists",
          addToContact: "Add a tag to a contact",
          removeFromContact: "Remove a tag association from a contact",
          addContact: "Add a contact to a list",
          updateContactStatus: "Add or update a contact's status on a list",
        },
      }),

    // Contact
    email: z
      .string()
      .optional()
      .meta({
        ...on("contact", "create", "sync"),
        title: "Email",
        description: "The contact's email address",
        requiredWhenShown: true,
      }),
    firstName: z
      .string()
      .optional()
      .meta({ ...on("contact", "create", "sync", "update"), title: "First Name" }),
    lastName: z
      .string()
      .optional()
      .meta({ ...on("contact", "create", "sync", "update"), title: "Last Name" }),
    phone: z
      .string()
      .optional()
      .meta({ ...on("contact", "create", "sync", "update"), title: "Phone" }),
    contactId: z
      .preprocess(
        (value) => (value === undefined || value === null ? undefined : String(value)),
        z.string().optional(),
      )
      .meta({
        ...on("contact", "get", "update", "delete"),
        title: "Contact ID",
        description: "The ID of the contact",
        requiredWhenShown: true,
      }),
    contactFields: customFields.default({}).meta({
      ui: "collection",
      ...on("contact", "create", "sync", "update"),
      title: "Additional Fields",
    }),

    // Deal
    dealTitle: z
      .string()
      .optional()
      .meta({
        ...on("deal", "create"),
        title: "Title",
        description: "The deal title",
        requiredWhenShown: true,
      }),
    dealValue: z
      .number()
      .optional()
      .meta({
        ...on("deal", "create", "update"),
        title: "Value",
        description: "The deal value in cents, for example 10000 for $100.00",
      }),
    dealCurrency: z
      .string()
      .optional()
      .meta({
        ...on("deal", "create", "update"),
        title: "Currency",
        description: "Three-letter currency code, for example USD",
      }),
    dealContact: z
      .preprocess(
        (value) => (value === undefined || value === null ? undefined : String(value)),
        z.string().optional(),
      )
      .meta({
        ...on("deal", "create", "update"),
        title: "Contact ID",
        description: "The ID of the primary contact for the deal",
      }),
    dealAccount: z
      .preprocess(
        (value) => (value === undefined || value === null ? undefined : String(value)),
        z.string().optional(),
      )
      .meta({
        ...on("deal", "create", "update"),
        title: "Account ID",
        description: "The ID of the account for the deal",
      }),
    dealGroup: z
      .preprocess(
        (value) => (value === undefined || value === null ? undefined : String(value)),
        z.string().optional(),
      )
      .meta({
        ...on("deal", "create", "update"),
        title: "Pipeline ID",
        description: "The pipeline/group ID for the deal",
      }),
    dealStage: z
      .preprocess(
        (value) => (value === undefined || value === null ? undefined : String(value)),
        z.string().optional(),
      )
      .meta({
        ...on("deal", "create", "update"),
        title: "Stage ID",
        description: "The stage ID for the deal",
      }),
    dealOwner: z
      .preprocess(
        (value) => (value === undefined || value === null ? undefined : String(value)),
        z.string().optional(),
      )
      .meta({
        ...on("deal", "create", "update"),
        title: "Owner ID",
        description: "The owner user ID for the deal",
      }),
    dealId: z
      .preprocess(
        (value) => (value === undefined || value === null ? undefined : String(value)),
        z.string().optional(),
      )
      .meta({
        ...on("deal", "get", "update", "delete"),
        title: "Deal ID",
        description: "The ID of the deal",
        requiredWhenShown: true,
      }),
    dealFields: customFields.default({}).meta({
      ui: "collection",
      ...on("deal", "create", "update"),
      title: "Additional Fields",
    }),

    // Account
    accountName: z
      .string()
      .optional()
      .meta({
        ...on("account", "create"),
        title: "Name",
        description: "The account name",
        requiredWhenShown: true,
      }),
    accountUrl: z
      .string()
      .optional()
      .meta({ ...on("account", "create", "update"), title: "Account URL" }),
    accountId: z
      .preprocess(
        (value) => (value === undefined || value === null ? undefined : String(value)),
        z.string().optional(),
      )
      .meta({
        ...on("account", "get", "update", "delete"),
        title: "Account ID",
        description: "The ID of the account",
        requiredWhenShown: true,
      }),
    accountFields: customFields.default({}).meta({
      ui: "collection",
      ...on("account", "create", "update"),
      title: "Additional Fields",
    }),

    // Tag
    tagName: z
      .string()
      .optional()
      .meta({
        ...on("tag", "create"),
        title: "Tag Name",
        description: "The tag name",
        requiredWhenShown: true,
      }),
    tagType: z
      .string()
      .default("contact")
      .meta({
        ...on("tag", "create"),
        title: "Tag Type",
        description: 'The tag type. Use "contact" for contact tags',
      }),
    tagDescription: z
      .string()
      .optional()
      .meta({ ...on("tag", "create"), title: "Description" }),
    tagId: z
      .preprocess(
        (value) => (value === undefined || value === null ? undefined : String(value)),
        z.string().optional(),
      )
      .meta({
        ...on("tag", "addToContact"),
        title: "Tag ID",
        description: "The ID of the tag",
        requiredWhenShown: true,
      }),
    tagContactId: z
      .preprocess(
        (value) => (value === undefined || value === null ? undefined : String(value)),
        z.string().optional(),
      )
      .meta({
        ...on("tag", "addToContact"),
        title: "Contact ID",
        description: "The ID of the contact",
        requiredWhenShown: true,
      }),
    contactTagId: z
      .preprocess(
        (value) => (value === undefined || value === null ? undefined : String(value)),
        z.string().optional(),
      )
      .meta({
        ...on("tag", "removeFromContact"),
        title: "Contact Tag ID",
        description: "The ID of the contact-tag association to remove",
        requiredWhenShown: true,
      }),

    // List
    listId: z
      .preprocess(
        (value) => (value === undefined || value === null ? undefined : String(value)),
        z.string().optional(),
      )
      .meta({
        ...on("list", "get", "addContact", "updateContactStatus"),
        title: "List ID",
        description: "The ID of the list",
        requiredWhenShown: true,
      }),
    listContactId: z
      .preprocess(
        (value) => (value === undefined || value === null ? undefined : String(value)),
        z.string().optional(),
      )
      .meta({
        ...on("list", "addContact", "updateContactStatus"),
        title: "Contact ID",
        description: "The ID of the contact",
        requiredWhenShown: true,
      }),
    listStatus: z
      .enum(CONTACT_STATUSES)
      .default("1")
      .meta({
        ...on("list", "addContact", "updateContactStatus"),
        title: "Status",
        description: "The contact's subscription status on the list",
        labels: {
          "-1": "Any",
          "0": "Unconfirmed",
          "1": "Subscribed",
          "2": "Unsubscribed",
          "3": "Bounced",
        },
      }),

    returnAll: z.boolean().default(false).meta(isList),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(100)
      .meta({
        showWhen: [
          listCondition("contact"),
          listCondition("deal"),
          listCondition("account"),
          listCondition("tag"),
          listCondition("list"),
        ],
        description: "Max number of results to return",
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

export type ActiveCampaignConfig = z.output<typeof activecampaignConfig>;
