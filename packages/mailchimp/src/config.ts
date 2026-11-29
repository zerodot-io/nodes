// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the Mailchimp Marketing API.

export const RESOURCES = ["member", "memberTag", "listGroup", "campaign"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  member: ["create", "delete", "get", "getAll", "update"],
  memberTag: ["create", "delete"],
  listGroup: ["getAll"],
  campaign: ["delete", "get", "getAll", "replicate", "resend", "send"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const MEMBER_STATUSES = [
  "subscribed",
  "unsubscribed",
  "cleaned",
  "pending",
  "transactional",
] as const;
export const EMAIL_TYPES = ["html", "text"] as const;
export const CAMPAIGN_STATUSES = ["save", "paused", "schedule", "sending", "sent"] as const;

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

const needsList = on({
  member: ["create", "delete", "get", "getAll", "update"],
  memberTag: ["create", "delete"],
  listGroup: ["getAll"],
});
const needsEmail = on({
  member: ["create", "delete", "get", "update"],
  memberTag: ["create", "delete"],
});
const writesMember = on({ member: ["create", "update"] });
const needsCampaign = on({
  campaign: ["delete", "get", "replicate", "resend", "send"],
});
const isList = on({ member: ["getAll"], listGroup: ["getAll"], campaign: ["getAll"] });

const ISO_HINT = "A date and time as ISO 8601, such as 2025-01-31T10:00:00+00:00";

export const mailchimpConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("member")
      .meta({
        labels: {
          member: "Member",
          memberTag: "Member Tag",
          listGroup: "List Group",
          campaign: "Campaign",
        },
        hints: {
          member: "A person in an audience (a list)",
          memberTag: "Add tags to a member or remove tags from a member",
          listGroup: "The groups (interest categories and interests) of an audience",
          campaign: "An email campaign",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getAll")
      .meta({
        labels: {
          create: "Create",
          delete: "Delete",
          get: "Get",
          getAll: "Get Many",
          update: "Update",
          replicate: "Replicate",
          resend: "Resend",
          send: "Send",
        },
        hints: {
          create: "Add a member to an audience, or add tags to a member",
          delete: "Archive a member, or delete a campaign, or remove tags from a member",
          get: "Get one member or one campaign",
          getAll: "Get many members, groups, or campaigns",
          update: "Change a member",
          replicate: "Make a copy of a campaign",
          resend: "Make a new campaign for the members that did not open a sent campaign",
          send: "Send a campaign now",
        },
      }),
    // Mailchimp has no list of audiences in the SDK form. The ID is in Audience, Settings.
    list: z
      .string()
      .optional()
      .meta({
        ...needsList,
        title: "List ID",
        description: "The ID of the audience. See Audience, Settings, Audience name and defaults",
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...needsEmail,
        description: "The email address of the member",
      }),
    status: z
      .enum(MEMBER_STATUSES)
      .default("subscribed")
      .meta({
        showWhen: { resource: ["member"], operation: ["create"] },
        labels: {
          subscribed: "Subscribed",
          unsubscribed: "Unsubscribed",
          cleaned: "Cleaned",
          pending: "Pending",
          transactional: "Transactional",
        },
        hints: {
          subscribed: "The member gets the campaigns",
          unsubscribed: "The member does not get the campaigns",
          cleaned: "The address bounced, and Mailchimp stopped the emails to it",
          pending: "The member must confirm the subscription by email",
          transactional: "The member gets only transactional emails",
        },
      }),
    updateStatus: z
      .enum(MEMBER_STATUSES)
      .optional()
      .meta({
        showWhen: { resource: ["member"], operation: ["update"] },
        title: "Status",
        labels: {
          subscribed: "Subscribed",
          unsubscribed: "Unsubscribed",
          cleaned: "Cleaned",
          pending: "Pending",
          transactional: "Transactional",
        },
        hints: {
          subscribed: "The member gets the campaigns",
          unsubscribed: "The member does not get the campaigns",
          cleaned: "The address bounced, and Mailchimp stopped the emails to it",
          pending: "The member must confirm the subscription by email",
          transactional: "The member gets only transactional emails",
        },
      }),
    statusIfNew: z
      .enum(MEMBER_STATUSES)
      .default("subscribed")
      .meta({
        showWhen: { resource: ["member"], operation: ["update"] },
        title: "Status If New",
        description:
          "Mailchimp adds the member with this status when the email is not in the list yet",
        labels: {
          subscribed: "Subscribed",
          unsubscribed: "Unsubscribed",
          cleaned: "Cleaned",
          pending: "Pending",
          transactional: "Transactional",
        },
      }),
    skipMergeValidation: z
      .boolean()
      .default(false)
      .meta({
        showWhen: { resource: ["member"], operation: ["update"] },
        title: "Skip Merge Validation",
        description: "Accept the member when required merge fields are empty",
      }),
    emailType: z
      .enum(EMAIL_TYPES)
      .optional()
      .meta({
        ...writesMember,
        labels: { html: "HTML", text: "Text" },
        hints: { html: "The member gets HTML emails", text: "The member gets plain text emails" },
      }),
    mergeFields: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...writesMember,
        ui: "fields",
        description: "Merge fields of the member. The name is the merge tag, such as FNAME",
      }),
    interests: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...writesMember,
        title: "Interests",
        ui: "fields",
        description:
          "Groups of the member. The name is the ID of the interest. The value is true or false",
      }),
    language: z
      .string()
      .optional()
      .meta({
        ...writesMember,
        description: "The language of the member, as a code such as en or fr",
      }),
    vip: z
      .boolean()
      .optional()
      .meta({
        ...writesMember,
        title: "VIP",
        description: "Mark the member as VIP",
      }),
    latitude: z
      .number()
      .min(-90)
      .max(90)
      .optional()
      .meta({
        ...writesMember,
        description: "The latitude of the location of the member. Set also the longitude",
      }),
    longitude: z
      .number()
      .min(-180)
      .max(180)
      .optional()
      .meta({
        ...writesMember,
        description: "The longitude of the location of the member. Set also the latitude",
      }),
    ipSignup: z
      .string()
      .optional()
      .meta({
        ...writesMember,
        title: "IP Signup",
        description: "The IP address that the member used to sign up",
      }),
    ipOptIn: z
      .string()
      .optional()
      .meta({
        ...writesMember,
        title: "IP Opt-In",
        description: "The IP address that the member used to confirm the subscription",
      }),
    timestampSignup: z
      .string()
      .optional()
      .meta({
        ...writesMember,
        description: `The time of the sign-up. ${ISO_HINT}`,
      }),
    timestampOpt: z
      .string()
      .optional()
      .meta({
        ...writesMember,
        title: "Timestamp Opt-In",
        description: `The time of the confirmation. ${ISO_HINT}`,
      }),
    memberTags: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["member"], operation: ["create"] },
        title: "Tags",
        description: "Tag names with commas between",
      }),
    deletePermanent: z
      .boolean()
      .default(false)
      .meta({
        showWhen: { resource: ["member"], operation: ["delete"] },
        description:
          "Delete the member for always. Off: Mailchimp archives the member, and you can add the member again",
      }),
    // member tags
    tags: z
      .string()
      .optional()
      .meta({
        ...on({ memberTag: ["create", "delete"] }),
        description: "Tag names with commas between",
      }),
    isSyncing: z
      .boolean()
      .default(false)
      .meta({
        ...on({ memberTag: ["create", "delete"] }),
        title: "Is Syncing",
        description:
          "On: the change does not start automations. Use it when you sync data from another system",
      }),
    // list groups
    categoryId: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["listGroup"], operation: ["getAll"] },
        title: "Category ID",
        description: "The ID of a group category. Empty: get the categories. Set: get its groups",
      }),
    // campaigns
    campaignId: z
      .string()
      .optional()
      .meta({
        ...needsCampaign,
        title: "Campaign ID",
      }),
    memberFilters: z
      .object({
        status: z.enum(MEMBER_STATUSES).meta({
          labels: {
            subscribed: "Subscribed",
            unsubscribed: "Unsubscribed",
            cleaned: "Cleaned",
            pending: "Pending",
            transactional: "Transactional",
          },
        }),
        emailType: z.enum(EMAIL_TYPES).meta({
          labels: { html: "HTML", text: "Text" },
        }),
        beforeLastChanged: z.string().meta({
          title: "Before Last Changed",
          description: `Only members that changed before this time. ${ISO_HINT}`,
        }),
        sinceLastChanged: z.string().meta({
          title: "Since Last Changed",
          description: `Only members that changed after this time. ${ISO_HINT}`,
        }),
        beforeTimestampOpt: z.string().meta({
          title: "Before Timestamp Opt-In",
          description: `Only members that confirmed before this time. ${ISO_HINT}`,
        }),
        sinceTimestampOpt: z.string().meta({
          title: "Since Timestamp Opt-In",
          description: `Only members that confirmed after this time. ${ISO_HINT}`,
        }),
      })
      .partial()
      .default({})
      .meta({ showWhen: { resource: ["member"], operation: ["getAll"] }, title: "Filters" }),
    campaignFilters: z
      .object({
        status: z.enum(CAMPAIGN_STATUSES).meta({
          labels: {
            save: "Save",
            paused: "Paused",
            schedule: "Schedule",
            sending: "Sending",
            sent: "Sent",
          },
        }),
        list: z
          .string()
          .meta({ title: "List ID", description: "Only campaigns for this audience" }),
        beforeCreateTime: z.string().meta({
          description: `Only campaigns made before this time. ${ISO_HINT}`,
        }),
        sinceCreateTime: z.string().meta({
          description: `Only campaigns made after this time. ${ISO_HINT}`,
        }),
        beforeSendTime: z.string().meta({
          description: `Only campaigns sent before this time. ${ISO_HINT}`,
        }),
        sinceSendTime: z.string().meta({
          description: `Only campaigns sent after this time. ${ISO_HINT}`,
        }),
        sortField: z
          .enum(["create_time", "send_time"])
          .meta({ labels: { create_time: "Create Time", send_time: "Send Time" } }),
        sortDirection: z
          .enum(["ASC", "DESC"])
          .meta({ labels: { ASC: "Ascending", DESC: "Descending" } }),
      })
      .partial()
      .default({})
      .meta({ showWhen: { resource: ["campaign"], operation: ["getAll"] }, title: "Filters" }),
    returnAll: z.boolean().default(false).meta(isList),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(50)
      .meta({
        showWhen: [
          { resource: ["member"], operation: ["getAll"], returnAll: [false] },
          { resource: ["listGroup"], operation: ["getAll"], returnAll: [false] },
          { resource: ["campaign"], operation: ["getAll"], returnAll: [false] },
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

export type MailchimpConfig = z.output<typeof mailchimpConfig>;
