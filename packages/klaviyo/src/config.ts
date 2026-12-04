// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the Klaviyo API.

export const RESOURCES = ["profile", "list", "event", "campaign"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  profile: ["getMany", "get", "create", "update"],
  list: ["getMany", "get", "create", "addProfiles", "removeProfiles"],
  event: ["create", "getMany", "get"],
  campaign: ["getMany", "get"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const CAMPAIGN_CHANNELS = ["email", "sms", "mobile_push"] as const;

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

const needsProfile = on({ profile: ["get", "update"] });
const writesProfile = on({ profile: ["create", "update"] });
const needsList = on({ list: ["get", "addProfiles", "removeProfiles"] });
const needsEvent = on({ event: ["get"] });
const needsCampaign = on({ campaign: ["get"] });
const isList = on({
  profile: ["getMany"],
  list: ["getMany"],
  event: ["getMany"],
  campaign: ["getMany"],
});

export const klaviyoConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("profile")
      .meta({
        labels: {
          profile: "Profile",
          list: "List",
          event: "Event",
          campaign: "Campaign",
        },
        hints: {
          profile: "A person in Klaviyo",
          list: "A list of profiles",
          event: "An event on a profile, such as a purchase or a page view",
          campaign: "An email, SMS, or mobile push campaign (read only)",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getMany")
      .meta({
        labels: {
          getMany: "Get Many",
          get: "Get",
          create: "Create",
          update: "Update",
          addProfiles: "Add Profiles",
          removeProfiles: "Remove Profiles",
        },
        hints: {
          getMany: "Get many items",
          get: "Get one item by ID",
          create: "Create an item",
          update: "Change an item",
          addProfiles: "Add profiles to a list",
          removeProfiles: "Remove profiles from a list",
        },
      }),

    // Profile
    profileId: z
      .string()
      .optional()
      .meta({
        ...needsProfile,
        title: "Profile ID",
        description: "The Klaviyo profile ID",
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...writesProfile,
        description: "The email address of the profile",
      }),
    phoneNumber: z
      .string()
      .optional()
      .meta({
        ...writesProfile,
        title: "Phone Number",
        description: "The phone number of the profile, in E.164 format",
      }),
    externalId: z
      .string()
      .optional()
      .meta({
        ...writesProfile,
        title: "External ID",
        description: "An ID from your own system",
      }),
    firstName: z
      .string()
      .optional()
      .meta({
        ...writesProfile,
        title: "First Name",
      }),
    lastName: z
      .string()
      .optional()
      .meta({
        ...writesProfile,
        title: "Last Name",
      }),
    organization: z.string().optional().meta(writesProfile),
    title: z
      .string()
      .optional()
      .meta({
        ...writesProfile,
        title: "Job Title",
        description: "The job title of the profile",
      }),
    image: z
      .string()
      .optional()
      .meta({
        ...writesProfile,
        title: "Image URL",
        description: "A URL of the profile image",
      }),
    profileProperties: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...writesProfile,
        title: "Properties",
        ui: "fields",
        description: "Custom properties of the profile",
      }),

    // List
    listId: z
      .string()
      .optional()
      .meta({
        ...needsList,
        title: "List ID",
        description: "The Klaviyo list ID",
      }),
    listName: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["list"], operation: ["create"] },
        title: "Name",
        description: "The name of the list",
      }),
    profileIds: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["list"], operation: ["addProfiles", "removeProfiles"] },
        title: "Profile IDs",
        description: "Profile IDs with commas between",
      }),

    // Event
    eventId: z
      .string()
      .optional()
      .meta({
        ...needsEvent,
        title: "Event ID",
        description: "The Klaviyo event ID",
      }),
    metricName: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["event"], operation: ["create"] },
        title: "Metric Name",
        description: 'The name of the event metric, such as "Placed Order"',
      }),
    eventProfileEmail: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["event"], operation: ["create"] },
        title: "Profile Email",
        description: "The email of the profile for the event. Set this or Profile ID",
      }),
    eventProfileId: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["event"], operation: ["create"] },
        title: "Profile ID",
        description: "The Klaviyo profile ID for the event. Set this or Profile Email",
      }),
    eventValue: z
      .number()
      .optional()
      .meta({
        showWhen: { resource: ["event"], operation: ["create"] },
        title: "Value",
        description: "A numeric value of the event, such as a price",
      }),
    eventTime: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["event"], operation: ["create"] },
        title: "Time",
        description: "The event time as ISO 8601, such as 2025-01-31T10:00:00+00:00",
      }),
    uniqueId: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["event"], operation: ["create"] },
        title: "Unique ID",
        description: "A unique ID for the event. Klaviyo uses it to remove duplicates",
      }),
    eventProperties: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        showWhen: { resource: ["event"], operation: ["create"] },
        title: "Properties",
        ui: "fields",
        description: "Custom properties of the event",
      }),

    // Campaign
    campaignId: z
      .string()
      .optional()
      .meta({
        ...needsCampaign,
        title: "Campaign ID",
        description: "The Klaviyo campaign ID",
      }),
    campaignChannel: z
      .enum(CAMPAIGN_CHANNELS)
      .default("email")
      .meta({
        showWhen: { resource: ["campaign"], operation: ["getMany"] },
        title: "Channel",
        labels: { email: "Email", sms: "SMS", mobile_push: "Mobile Push" },
        description: "The campaign channel. Klaviyo needs this to list campaigns",
      }),

    returnAll: z.boolean().default(false).meta(isList),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(50)
      .meta({
        showWhen: [
          { resource: ["profile"], operation: ["getMany"], returnAll: [false] },
          { resource: ["list"], operation: ["getMany"], returnAll: [false] },
          { resource: ["event"], operation: ["getMany"], returnAll: [false] },
          { resource: ["campaign"], operation: ["getMany"], returnAll: [false] },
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

export type KlaviyoConfig = z.output<typeof klaviyoConfig>;
