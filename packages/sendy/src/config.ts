// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["subscriber", "campaign"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  subscriber: ["subscribe", "unsubscribe", "status", "activeCount", "delete"],
  campaign: ["create"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const sendyConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("subscriber")
      .meta({
        labels: {
          subscriber: "Subscriber",
          campaign: "Campaign",
        },
        hints: {
          subscriber: "Subscribe, unsubscribe, or inspect subscribers",
          campaign: "Create a campaign draft, send, or schedule it",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("subscribe")
      .meta({
        labels: {
          subscribe: "Subscribe",
          unsubscribe: "Unsubscribe",
          status: "Subscription Status",
          activeCount: "Active Subscriber Count",
          delete: "Delete",
          create: "Create",
        },
        hints: {
          subscribe: "Add or update a subscriber in a list",
          unsubscribe: "Unsubscribe an email address from a list",
          status: "Get the subscription status of an email address",
          activeCount: "Get the active subscriber count for a list",
          delete: "Delete a subscriber from a list",
          create: "Create a campaign draft, send it, or schedule it",
        },
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...on("subscriber", "subscribe", "unsubscribe", "status", "delete"),
        title: "Email",
        description: "The subscriber's email address",
        requiredWhenShown: true,
      }),
    listId: z
      .string()
      .optional()
      .meta({
        ...on("subscriber", "subscribe", "unsubscribe", "status", "activeCount", "delete"),
        title: "List ID",
        description: "The encrypted list ID from Sendy",
        requiredWhenShown: true,
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on("subscriber", "subscribe"),
        title: "Name",
        description: "The subscriber's name",
      }),
    country: z
      .string()
      .optional()
      .meta({
        ...on("subscriber", "subscribe"),
        title: "Country",
        description: "Two-letter country code",
      }),
    ipaddress: z
      .string()
      .optional()
      .meta({
        ...on("subscriber", "subscribe"),
        title: "IP Address",
        description: "The subscriber's IP address",
      }),
    referrer: z
      .string()
      .optional()
      .meta({
        ...on("subscriber", "subscribe"),
        title: "Referrer",
        description: "The URL where the subscriber signed up",
      }),
    gdpr: z
      .boolean()
      .optional()
      .meta({
        ...on("subscriber", "subscribe"),
        title: "GDPR",
        description: "Set to true when signing up EU users in a GDPR-compliant manner",
      }),
    silent: z
      .boolean()
      .optional()
      .meta({
        ...on("subscriber", "subscribe"),
        title: "Silent",
        description: "Set to true to bypass double opt-in and subscribe as single opt-in",
      }),
    fromName: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "From Name",
        description: "The sender name",
        requiredWhenShown: true,
      }),
    fromEmail: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "From Email",
        description: "The sender email address",
        requiredWhenShown: true,
      }),
    replyTo: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "Reply To",
        description: "The reply-to email address",
        requiredWhenShown: true,
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "Title",
        description: "Internal campaign title",
        requiredWhenShown: true,
      }),
    subject: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "Subject",
        description: "Email subject line",
        requiredWhenShown: true,
      }),
    htmlText: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        ui: "textarea",
        title: "HTML",
        description: "HTML version of the campaign",
        requiredWhenShown: true,
      }),
    plainText: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        ui: "textarea",
        title: "Plain Text",
        description: "Plain text version of the campaign",
      }),
    listIds: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "List IDs",
        description: "Comma-separated list IDs to send to",
      }),
    segmentIds: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "Segment IDs",
        description: "Comma-separated segment IDs to send to",
      }),
    excludeListIds: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "Exclude List IDs",
        description: "Comma-separated list IDs to exclude",
      }),
    excludeSegmentIds: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "Exclude Segment IDs",
        description: "Comma-separated segment IDs to exclude",
      }),
    brandId: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "Brand ID",
        description: "Brand ID, required when creating a draft campaign",
      }),
    queryString: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "Query String",
        description: "Query string appended to links, for example Google Analytics tags",
      }),
    trackOpens: z
      .number()
      .int()
      .min(0)
      .max(2)
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "Track Opens",
        description: "0 to disable, 1 to enable, 2 for anonymous opens tracking",
      }),
    trackClicks: z
      .number()
      .int()
      .min(0)
      .max(2)
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "Track Clicks",
        description: "0 to disable, 1 to enable, 2 for anonymous clicks tracking",
      }),
    sendCampaign: z
      .boolean()
      .default(false)
      .meta({
        ...on("campaign", "create"),
        title: "Send Campaign",
        description: "Set to true to send the campaign instead of only creating a draft",
      }),
    scheduleDateTime: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "Schedule Date/Time",
        description: "Schedule time, for example June 15, 2021 6:05pm",
      }),
    scheduleTimezone: z
      .string()
      .optional()
      .meta({
        ...on("campaign", "create"),
        title: "Schedule Timezone",
        description: "PHP timezone name used with Schedule Date/Time",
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
    if (config.resource === "campaign" && config.operation === "create") {
      if (config.sendCampaign && !config.listIds?.trim() && !config.segmentIds?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["listIds"],
          message: "Sending a campaign needs list IDs or segment IDs",
        });
      }
      if (!config.sendCampaign && !config.brandId?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["brandId"],
          message: "Creating a draft campaign needs a brand ID",
        });
      }
    }
  });

export type SendyConfig = z.output<typeof sendyConfig>;
