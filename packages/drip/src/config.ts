// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["subscriber", "tag", "event", "campaign", "workflow"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  subscriber: ["createOrUpdate", "get", "getMany", "unsubscribeAll", "delete"],
  tag: ["list", "apply", "remove"],
  event: ["record"],
  campaign: ["list", "get", "activate", "pause", "subscribe"],
  workflow: ["list", "get", "activate", "pause", "startSubscriber", "removeSubscriber"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const SUBSCRIBER_STATUSES = ["active", "unsubscribed", "all", "prospect", "lead"] as const;

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

const needsSubscriber = on({
  subscriber: ["get", "unsubscribeAll", "delete"],
  tag: ["remove"],
});
const needsCampaign = on({ campaign: ["get", "activate", "pause", "subscribe"] });
const needsWorkflow = on({
  workflow: ["get", "activate", "pause", "startSubscriber", "removeSubscriber"],
});
const isList = on({
  subscriber: ["getMany"],
  tag: ["list"],
  campaign: ["list"],
  workflow: ["list"],
});

export const dripConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("subscriber")
      .meta({
        labels: {
          subscriber: "Subscriber",
          tag: "Tag",
          event: "Event",
          campaign: "Campaign",
          workflow: "Workflow",
        },
        hints: {
          subscriber: "A person in a Drip account",
          tag: "A label on a subscriber",
          event: "A custom event for a subscriber",
          campaign: "An email campaign",
          workflow: "An automation workflow",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getMany")
      .meta({
        labels: {
          createOrUpdate: "Create or Update",
          get: "Get",
          getMany: "Get Many",
          unsubscribeAll: "Unsubscribe From All",
          delete: "Delete",
          list: "List",
          apply: "Apply",
          remove: "Remove",
          record: "Record",
          activate: "Activate",
          pause: "Pause",
          subscribe: "Subscribe",
          startSubscriber: "Start Subscriber",
          removeSubscriber: "Remove Subscriber",
        },
        hints: {
          createOrUpdate: "Create a subscriber, or update a subscriber if it exists",
          get: "Get one subscriber, campaign, or workflow",
          getMany: "Get many subscribers",
          unsubscribeAll: "Unsubscribe a subscriber from all mailings",
          delete: "Delete a subscriber",
          list: "Get many tags, campaigns, or workflows",
          apply: "Apply a tag to a subscriber",
          remove: "Remove a tag from a subscriber",
          record: "Record a custom event",
          activate: "Activate a campaign or workflow",
          pause: "Pause a campaign or workflow",
          subscribe: "Subscribe someone to a campaign",
          startSubscriber: "Start a subscriber on a workflow",
          removeSubscriber: "Remove a subscriber from a workflow",
        },
      }),
    // Subscriber identification
    idOrEmail: z
      .string()
      .optional()
      .meta({
        ...needsSubscriber,
        title: "Subscriber ID or Email",
        description: "The subscriber ID or email address",
      }),
    // Subscriber create/update
    email: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["subscriber"], operation: ["createOrUpdate"] },
          { resource: ["tag"], operation: ["apply"] },
          { resource: ["event"], operation: ["record"] },
          { resource: ["campaign"], operation: ["subscribe"] },
          { resource: ["workflow"], operation: ["startSubscriber"] },
        ],
        description: "The email address of the subscriber",
      }),
    newEmail: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["subscriber"], operation: ["createOrUpdate"] },
        title: "New Email",
        description: "A new email address for an existing subscriber",
      }),
    subscriberId: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["subscriber"], operation: ["createOrUpdate"] },
        title: "Subscriber ID",
        description: "The Drip subscriber ID. Use it to update by ID instead of email",
      }),
    timeZone: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["subscriber"], operation: ["createOrUpdate"] },
        description: "The subscriber's time zone, such as America/Los_Angeles",
      }),
    utcOffset: z
      .number()
      .int()
      .optional()
      .meta({
        showWhen: { resource: ["subscriber"], operation: ["createOrUpdate"] },
        title: "UTC Offset",
        description: "The subscriber's UTC offset in minutes",
      }),
    ipAddress: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["subscriber"], operation: ["createOrUpdate"] },
        title: "IP Address",
        description: "The subscriber's IP address",
      }),
    customFields: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        showWhen: { resource: ["subscriber"], operation: ["createOrUpdate"] },
        ui: "fields",
        description: "Custom fields for the subscriber",
      }),
    tags: z
      .array(z.string())
      .optional()
      .meta({
        showWhen: { resource: ["subscriber"], operation: ["createOrUpdate"] },
        description: "Tags to apply to the subscriber",
      }),
    removeTags: z
      .array(z.string())
      .optional()
      .meta({
        showWhen: { resource: ["subscriber"], operation: ["createOrUpdate"] },
        title: "Remove Tags",
        description: "Tags to remove from the subscriber",
      }),
    prospect: z
      .boolean()
      .optional()
      .meta({
        showWhen: { resource: ["subscriber"], operation: ["createOrUpdate"] },
        description: "Mark the subscriber as a prospect",
      }),
    baseLeadScore: z
      .number()
      .int()
      .optional()
      .meta({
        showWhen: { resource: ["subscriber"], operation: ["createOrUpdate"] },
        title: "Base Lead Score",
        description: "An integer base lead score to assign to the subscriber",
      }),
    euConsent: z
      .enum(["granted", "denied", "unknown"])
      .optional()
      .meta({
        showWhen: { resource: ["subscriber"], operation: ["createOrUpdate"] },
        title: "EU Consent",
        labels: { granted: "Granted", denied: "Denied", unknown: "Unknown" },
        description: "Whether the subscriber has granted EU consent",
      }),
    euConsentMessage: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["subscriber"], operation: ["createOrUpdate"] },
        title: "EU Consent Message",
        description: "The message the subscriber consented to",
      }),
    // Subscriber list filters
    status: z
      .enum(SUBSCRIBER_STATUSES)
      .optional()
      .meta({
        showWhen: { resource: ["subscriber"], operation: ["getMany"] },
        labels: {
          active: "Active",
          unsubscribed: "Unsubscribed",
          all: "All",
          prospect: "Prospect",
          lead: "Lead",
        },
        description: "Filter subscribers by status",
      }),
    tagFilter: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["subscriber"], operation: ["getMany"] },
        title: "Tag",
        description: "Filter subscribers by tag",
      }),
    // Tag
    tag: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["tag"], operation: ["apply", "remove"] },
        description: "The tag name",
      }),
    // Event
    action: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["event"], operation: ["record"] },
        description: "The event action name, such as Signed up",
      }),
    occurredAt: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["event"], operation: ["record"] },
        title: "Occurred At",
        description: "When the event occurred, as an ISO 8601 date-time",
      }),
    properties: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        showWhen: { resource: ["event"], operation: ["record"] },
        ui: "fields",
        description: "Custom properties for the event",
      }),
    // Campaign / workflow IDs
    campaignId: z
      .string()
      .optional()
      .meta({
        ...needsCampaign,
        title: "Campaign ID",
        description: "The Drip campaign ID",
      }),
    workflowId: z
      .string()
      .optional()
      .meta({
        ...needsWorkflow,
        title: "Workflow ID",
        description: "The Drip workflow ID",
      }),
    // Campaign subscribe
    doubleOptin: z
      .boolean()
      .optional()
      .meta({
        showWhen: { resource: ["campaign"], operation: ["subscribe"] },
        title: "Double Opt-In",
        description: "Send a double opt-in confirmation email",
      }),
    startingEmailIndex: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        showWhen: { resource: ["campaign"], operation: ["subscribe"] },
        title: "Starting Email Index",
        description: "The index of the email to start from",
      }),
    reactivationLongTermInactive: z
      .boolean()
      .optional()
      .meta({
        showWhen: { resource: ["campaign"], operation: ["subscribe"] },
        title: "Reactivate Long-Term Inactive",
        description: "Reactivate a long-term inactive subscriber",
      }),
    // List controls
    returnAll: z.boolean().default(false).meta(isList),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(50)
      .meta({
        showWhen: [
          { resource: ["subscriber"], operation: ["getMany"], returnAll: [false] },
          { resource: ["tag"], operation: ["list"], returnAll: [false] },
          { resource: ["campaign"], operation: ["list"], returnAll: [false] },
          { resource: ["workflow"], operation: ["list"], returnAll: [false] },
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

export type DripConfig = z.output<typeof dripConfig>;
