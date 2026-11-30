// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the beehiiv API v2.

export const RESOURCES = [
  "subscription",
  "post",
  "publication",
  "segment",
  "customField",
  "automation",
  "tier",
  "referralProgram",
] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  subscription: ["create", "get", "getAll", "update", "delete", "addTag", "removeTag"],
  post: ["create", "get", "getAll", "delete"],
  publication: ["get", "getAll"],
  segment: ["get", "getAll", "getMembers", "delete"],
  customField: ["create", "getAll", "update", "delete"],
  automation: ["getAll", "addSubscriber"],
  tier: ["getAll"],
  referralProgram: ["get"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const SUBSCRIPTION_EXPAND = [
  "stats",
  "custom_fields",
  "referrals",
  "tags",
  "newsletter_lists",
  "subscription_premium_tiers",
] as const;
export const POST_EXPAND = [
  "stats",
  "free_web_content",
  "free_email_content",
  "free_rss_content",
  "premium_web_content",
  "premium_email_content",
  "recipients",
] as const;
export const PUBLICATION_EXPAND = [
  "stats",
  "stat_active_subscriptions",
  "stat_active_premium_subscriptions",
  "stat_active_free_subscriptions",
  "stat_average_open_rate",
  "stat_average_click_rate",
  "stat_total_sent",
  "stat_total_unique_opened",
  "stat_total_clicked",
] as const;
export const TIER_EXPAND = ["stats", "prices"] as const;
export const STATUSES = [
  "validating",
  "invalid",
  "pending",
  "active",
  "inactive",
  "needs_attention",
  "paused",
  "unset",
  "all",
] as const;
export const DOUBLE_OPT = ["not_set", "on", "off"] as const;
export const FIELD_KINDS = [
  "string",
  "integer",
  "double",
  "boolean",
  "date",
  "datetime",
  "list",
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
  subscription: ["getAll"],
  post: ["getAll"],
  publication: ["getAll"],
  segment: ["getAll", "getMembers"],
  customField: ["getAll"],
  automation: ["getAll"],
  tier: ["getAll"],
  referralProgram: ["get"],
});

const directionMeta = {
  labels: { asc: "Oldest First", desc: "Newest First" },
  hints: { asc: "Sort from the smallest to the largest value", desc: "Sort from the largest" },
};

export const beehiivConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("subscription")
      .meta({
        labels: {
          subscription: "Subscription",
          post: "Post",
          publication: "Publication",
          segment: "Segment",
          customField: "Custom Field",
          automation: "Automation",
          tier: "Tier",
          referralProgram: "Referral Program",
        },
        hints: {
          subscription: "Create, get, update, or delete a subscriber, and add or remove its tags",
          post: "Create, get, list, or delete a post",
          publication: "Get one publication or many publications",
          segment: "Get segments and their subscribers, or delete a segment",
          customField: "Create, list, update, or delete a custom field of subscribers",
          automation: "List automations, or add a subscriber to an automation",
          tier: "List the premium tiers of a publication",
          referralProgram: "Get the milestones and rewards of the referral program",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          getAll: "Get Many",
          update: "Update",
          delete: "Delete",
          addTag: "Add Tags",
          removeTag: "Remove Tags",
          getMembers: "Get Subscribers",
          addSubscriber: "Add Subscriber",
        },
        hints: {
          create: "Create a new item",
          get: "Get one item by its ID",
          getAll: "Get many items",
          update: "Change an item",
          delete: "Delete an item. This cannot be undone",
          addTag: "Add tags to a subscription. A tag that does not exist is created",
          removeTag: "Remove tags from a subscription. The tags stay in the publication",
          getMembers: "Get the subscribers that are in a segment",
          addSubscriber:
            "Add a subscriber to an automation. The automation needs an Add by API trigger",
        },
      }),
    publicationId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          {
            resource: RESOURCES.filter((resource) => resource !== "publication"),
          },
          { resource: ["publication"], operation: ["get"] },
        ],
        title: "Publication ID",
        placeholder: "pub_…",
        description:
          "The ID of the publication. It starts with pub_. Use Publication, Get Many to find it",
        requiredWhenShown: true,
      }),

    // subscription
    identifyBy: z
      .enum(["id", "email"])
      .default("email")
      .meta({
        ...on({ subscription: ["get", "update"] }),
        title: "Find By",
        labels: { id: "ID", email: "Email" },
        hints: { id: "Use the ID of the subscription", email: "Use the email address" },
      }),
    subscriptionId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["subscription"], operation: ["get", "update"], identifyBy: ["id"] },
          { resource: ["subscription"], operation: ["delete", "addTag", "removeTag"] },
          { resource: ["automation"], operation: ["addSubscriber"] },
        ],
        title: "Subscription ID",
        placeholder: "sub_…",
        description: "The ID of the subscription. It starts with sub_",
        requiredWhen: { resource: ["subscription"] },
      }),
    email: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["subscription"], operation: ["create"] },
          { resource: ["subscription"], operation: ["get", "update"], identifyBy: ["email"] },
          { resource: ["automation"], operation: ["addSubscriber"] },
        ],
        description:
          "The email address of the subscriber. For Add Subscriber, set this or Subscription ID",
        requiredWhen: { resource: ["subscription"] },
      }),
    tags: z
      .string()
      .optional()
      .meta({
        ...on({ subscription: ["addTag", "removeTag"] }),
        description: "Tag names with commas between",
        requiredWhenShown: true,
      }),
    expandSubscription: z
      .array(z.enum(SUBSCRIPTION_EXPAND))
      .default([])
      .meta({
        showWhen: [
          { resource: ["subscription"], operation: ["get", "getAll"] },
          { resource: ["segment"], operation: ["getMembers"] },
        ],
        title: "Expand",
        labels: {
          stats: "Stats",
          custom_fields: "Custom Fields",
          referrals: "Referrals",
          tags: "Tags",
          newsletter_lists: "Newsletter Lists",
          subscription_premium_tiers: "Premium Tiers",
        },
        hints: {
          stats: "Add the email stats of the subscription",
          custom_fields: "Add the values of the custom fields",
          referrals: "Add the subscriptions that this subscription referred",
          tags: "Add the tags",
          newsletter_lists: "Add the IDs of the newsletter lists",
          subscription_premium_tiers: "Add the premium tiers",
        },
      }),
    additionalFields: z
      .object({
        reactivateExisting: z.boolean().meta({
          description:
            "Subscribe again a subscriber who unsubscribed. Use it only if they chose it",
        }),
        sendWelcomeEmail: z.boolean().meta({ description: "Send the welcome email" }),
        doubleOptOverride: z.enum(DOUBLE_OPT).meta({
          title: "Double Opt-In",
          labels: { not_set: "Publication Default", on: "On", off: "Off" },
          hints: {
            not_set: "Use the double opt-in setting of the publication",
            on: "The subscriber must confirm the email address",
            off: "The subscriber is active at once",
          },
        }),
        tier: z.enum(["free", "premium"]).meta({
          labels: { free: "Free", premium: "Premium" },
          hints: { free: "A free subscription", premium: "A paid subscription" },
        }),
        premiumTiers: z.string().meta({ description: "Premium tier names with commas between" }),
        premiumTierIds: z.string().meta({
          title: "Premium Tier IDs",
          description: "Premium tier IDs with commas between",
        }),
        stripeCustomerId: z.string().meta({ title: "Stripe Customer ID" }),
        utmSource: z.string().meta({ title: "UTM Source" }),
        utmMedium: z.string().meta({ title: "UTM Medium" }),
        utmCampaign: z.string().meta({ title: "UTM Campaign" }),
        utmTerm: z.string().meta({ title: "UTM Term" }),
        utmContent: z.string().meta({ title: "UTM Content" }),
        referringSite: z.string().meta({ description: "The site that sent the subscriber" }),
        referralCode: z.string().meta({
          description: "The referral code of the subscriber who gets the credit for this one",
        }),
        automationIds: z.string().meta({
          title: "Automation IDs",
          description: "IDs of automations with commas between. Each needs an Add by API trigger",
        }),
        newsletterListIds: z.string().meta({
          title: "Newsletter List IDs",
          description: "IDs of newsletter lists with commas between",
        }),
        skipNewsletterListAutoSubscribe: z.boolean().meta({
          title: "Skip Newsletter List Auto Subscribe",
          description: "Do not add the subscriber to the lists that add new subscribers",
        }),
        complimentaryGiftId: z.string().meta({ title: "Complimentary Gift ID" }),
        customFields: z.record(z.string(), z.unknown()).meta({
          ui: "fields",
          description: "Values of custom fields. The name is the name of an existing custom field",
        }),
      })
      .partial()
      .default({})
      .meta(on({ subscription: ["create"] })),
    updateFields: z
      .object({
        newEmail: z.string().meta({ description: "A new email address for the subscription" }),
        tier: z.enum(["free", "premium"]).meta({
          labels: { free: "Free", premium: "Premium" },
          hints: { free: "A free subscription", premium: "A paid subscription" },
        }),
        premiumTiers: z.string().meta({ description: "Premium tier names with commas between" }),
        premiumTierIds: z.string().meta({
          title: "Premium Tier IDs",
          description: "Premium tier IDs with commas between",
        }),
        stripeCustomerId: z.string().meta({ title: "Stripe Customer ID" }),
        unsubscribe: z.boolean().meta({ description: "Unsubscribe the subscription" }),
        newsletterListIds: z.string().meta({
          title: "Subscribe To Newsletter List IDs",
          description: "IDs of newsletter lists with commas between. Adds to the lists it has",
        }),
        unsubscribeNewsletterListIds: z.string().meta({
          title: "Unsubscribe From Newsletter List IDs",
          description: "IDs of newsletter lists with commas between",
        }),
        complimentaryGiftId: z.string().meta({ title: "Complimentary Gift ID" }),
        customFields: z.record(z.string(), z.unknown()).meta({
          ui: "fields",
          description: "Values of custom fields. The name is the name of an existing custom field",
        }),
      })
      .partial()
      .default({})
      .meta(on({ subscription: ["update"] })),
    filters: z
      .object({
        status: z.enum(STATUSES).meta({
          labels: {
            validating: "Validating",
            invalid: "Invalid",
            pending: "Pending",
            active: "Active",
            inactive: "Inactive",
            needs_attention: "Needs Attention",
            paused: "Paused",
            unset: "Unset",
            all: "All",
          },
          hints: {
            validating: "beehiiv checks the email address",
            invalid: "The email address is not valid",
            pending: "The subscriber did not confirm the email address",
            active: "The subscriber gets emails",
            inactive: "The subscriber unsubscribed",
            needs_attention: "The subscription has a problem, such as a bounce",
            paused: "The subscription is paused",
            unset: "The subscription has no status",
            all: "Any status",
          },
        }),
        tier: z.enum(["free", "premium", "all"]).meta({
          labels: { free: "Free", premium: "Premium", all: "All" },
          hints: { free: "Free subscriptions", premium: "Paid subscriptions", all: "Any tier" },
        }),
        premiumTiers: z.string().meta({ description: "Premium tier names with commas between" }),
        premiumTierIds: z.string().meta({
          title: "Premium Tier IDs",
          description: "Premium tier IDs with commas between",
        }),
        email: z.string().meta({ description: "Only this email address (exact match)" }),
        creationDate: z.string().meta({
          description: "Only subscriptions that were created on this date, as YYYY/MM/DD",
        }),
        direction: z.enum(["asc", "desc"]).meta(directionMeta),
      })
      .partial()
      .default({})
      .meta(on({ subscription: ["getAll"] })),

    // post
    postId: z
      .string()
      .optional()
      .meta({
        ...on({ post: ["get", "delete"] }),
        title: "Post ID",
        placeholder: "post_…",
        description: "The ID of the post. It starts with post_",
        requiredWhenShown: true,
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on({ post: ["create"] }),
        description: "The title of the post",
        requiredWhenShown: true,
      }),
    subtitle: z
      .string()
      .optional()
      .meta({ ...on({ post: ["create"] }), description: "The subtitle of the post" }),
    bodyContent: z
      .string()
      .optional()
      .meta({
        ...on({ post: ["create"] }),
        ui: "code",
        description: "The content as HTML. Use inline styles. beehiiv removes style and link tags",
        requiredWhenShown: true,
      }),
    postFields: z
      .object({
        status: z.enum(["draft", "confirmed"]).meta({
          labels: { draft: "Draft", confirmed: "Confirmed" },
          hints: {
            draft: "Save the post. It is not sent",
            confirmed: "Send the post now, or at the Scheduled At time",
          },
        }),
        scheduledAt: z.string().meta({
          title: "Scheduled At",
          description: "A date and time as ISO 8601, such as 2026-01-31T09:00:00Z",
        }),
        postTemplateId: z.string().meta({ title: "Post Template ID" }),
        contentTags: z.string().meta({ description: "Content tag names with commas between" }),
        thumbnailImageUrl: z.string().meta({ title: "Thumbnail Image URL" }),
        newsletterListId: z.string().meta({
          title: "Newsletter List ID",
          description: "Send the post only to the subscribers of this list",
        }),
        guestAuthorIds: z.string().meta({
          title: "Guest Author IDs",
          description: "IDs of guest authors with commas between",
        }),
        emailCaptureType: z.enum(["none", "gated", "popup"]).meta({
          title: "Email Capture",
          labels: { none: "None", gated: "Gated", popup: "Popup" },
          hints: {
            none: "No email capture",
            gated: "Readers must give an email address to read the post",
            popup: "Show a popup that asks for an email address",
          },
        }),
      })
      .partial()
      .default({})
      .meta(on({ post: ["create"] })),
    expandPost: z
      .array(z.enum(POST_EXPAND))
      .default([])
      .meta({
        ...on({ post: ["get", "getAll"] }),
        title: "Expand",
        labels: {
          stats: "Stats",
          free_web_content: "Free Web Content",
          free_email_content: "Free Email Content",
          free_rss_content: "Free RSS Content",
          premium_web_content: "Premium Web Content",
          premium_email_content: "Premium Email Content",
          recipients: "Recipients",
        },
        hints: {
          stats: "Add the stats of the post",
          free_web_content: "Add the HTML of the free web version",
          free_email_content: "Add the HTML of the free email version",
          free_rss_content: "Add the HTML of the free RSS version",
          premium_web_content: "Add the HTML of the premium web version",
          premium_email_content: "Add the HTML of the premium email version",
          recipients: "Add the recipients of the post",
        },
      }),
    postFilters: z
      .object({
        audience: z.enum(["free", "premium", "all"]).meta({
          labels: { free: "Free", premium: "Premium", all: "All" },
          hints: { free: "Posts for free readers", premium: "Posts for paid readers", all: "Any" },
        }),
        platform: z.enum(["web", "email", "both", "all"]).meta({
          labels: { web: "Web", email: "Email", both: "Web and Email", all: "All" },
          hints: {
            web: "Posts only on the web",
            email: "Posts only in email",
            both: "Posts on the web and in email",
            all: "Any platform",
          },
        }),
        status: z.enum(["draft", "confirmed", "archived", "all"]).meta({
          labels: { draft: "Draft", confirmed: "Confirmed", archived: "Archived", all: "All" },
          hints: {
            draft: "Posts that are not scheduled",
            confirmed: "Posts that are sent, or that beehiiv will send",
            archived: "Posts that are not active",
            all: "Any status",
          },
        }),
        contentTags: z.string().meta({ description: "Content tag names with commas between" }),
        slugs: z.string().meta({ description: "Slugs with commas between" }),
        authors: z.string().meta({ description: "Author names with commas between" }),
        premiumTiers: z.string().meta({
          description: "Names of premium tiers with commas between. It scopes the expanded content",
        }),
        hiddenFromFeed: z.enum(["all", "true", "false"]).meta({
          title: "Hidden From Feed",
          labels: { all: "All", true: "Hidden", false: "Not Hidden" },
          hints: {
            all: "Do not filter",
            true: "Only posts that are hidden from the feed",
            false: "Only posts that are in the feed",
          },
        }),
        orderBy: z.enum(["created", "publish_date", "displayed_date"]).meta({
          title: "Order By",
          labels: {
            created: "Created",
            publish_date: "Publish Date",
            displayed_date: "Displayed Date",
          },
          hints: {
            created: "The time that the post was created",
            publish_date: "The time that the post was set to publish",
            displayed_date: "The date that readers see",
          },
        }),
        direction: z.enum(["asc", "desc"]).meta(directionMeta),
      })
      .partial()
      .default({})
      .meta(on({ post: ["getAll"] })),

    // publication
    expandPublication: z
      .array(z.enum(PUBLICATION_EXPAND))
      .default([])
      .meta({
        ...on({ publication: ["get", "getAll"] }),
        title: "Expand",
        labels: {
          stats: "All Stats",
          stat_active_subscriptions: "Active Subscriptions",
          stat_active_premium_subscriptions: "Active Premium Subscriptions",
          stat_active_free_subscriptions: "Active Free Subscriptions",
          stat_average_open_rate: "Average Open Rate",
          stat_average_click_rate: "Average Click Rate",
          stat_total_sent: "Total Sent",
          stat_total_unique_opened: "Total Unique Opens",
          stat_total_clicked: "Total Clicks",
        },
        hints: {
          stats: "Add all stats",
          stat_active_subscriptions: "Add the number of active subscriptions",
          stat_active_premium_subscriptions: "Add the number of active paid subscriptions",
          stat_active_free_subscriptions: "Add the number of active free subscriptions",
          stat_average_open_rate: "Add the average open rate",
          stat_average_click_rate: "Add the average click rate",
          stat_total_sent: "Add the number of emails that were sent",
          stat_total_unique_opened: "Add the number of emails that were opened",
          stat_total_clicked: "Add the number of link clicks",
        },
      }),

    // segment
    segmentId: z
      .string()
      .optional()
      .meta({
        ...on({ segment: ["get", "getMembers", "delete"] }),
        title: "Segment ID",
        placeholder: "seg_…",
        description: "The ID of the segment. It starts with seg_",
        requiredWhenShown: true,
      }),
    includeStats: z
      .boolean()
      .default(false)
      .meta({
        ...on({ segment: ["get", "getAll"], automation: ["getAll"] }),
        title: "Include Stats",
        description: "Add the stats",
      }),
    segmentFilters: z
      .object({
        type: z.enum(["dynamic", "static", "manual", "all"]).meta({
          labels: { dynamic: "Dynamic", static: "Static", manual: "Manual", all: "All" },
          hints: {
            dynamic: "The members change when the data changes",
            static: "The members are fixed when the segment is made",
            manual: "A person adds the members",
            all: "Any type",
          },
        }),
        status: z.enum(["pending", "processing", "completed", "failed", "all"]).meta({
          labels: {
            pending: "Pending",
            processing: "Processing",
            completed: "Completed",
            failed: "Failed",
            all: "All",
          },
          hints: {
            pending: "beehiiv did not start to calculate",
            processing: "beehiiv calculates the members",
            completed: "The calculation is done",
            failed: "The calculation failed",
            all: "Any status",
          },
        }),
        direction: z.enum(["asc", "desc"]).meta(directionMeta),
      })
      .partial()
      .default({})
      .meta(on({ segment: ["getAll"] })),

    // custom field
    customFieldId: z
      .string()
      .optional()
      .meta({
        ...on({ customField: ["update", "delete"] }),
        title: "Custom Field ID",
        description: "The ID of the custom field",
        requiredWhenShown: true,
      }),
    display: z
      .string()
      .optional()
      .meta({
        ...on({ customField: ["create", "update"] }),
        description: "The name of the custom field",
        requiredWhenShown: true,
      }),
    kind: z
      .enum(FIELD_KINDS)
      .default("string")
      .meta({
        ...on({ customField: ["create"] }),
        labels: {
          string: "Text",
          integer: "Whole Number",
          double: "Decimal Number",
          boolean: "Boolean",
          date: "Date",
          datetime: "Date and Time",
          list: "List",
        },
        hints: {
          string: "A text value",
          integer: "A number without decimals",
          double: "A number with decimals",
          boolean: "True or false",
          date: "A date",
          datetime: "A date with a time",
          list: "A list of values",
        },
      }),

    // automation
    automationId: z
      .string()
      .optional()
      .meta({
        ...on({ automation: ["addSubscriber"] }),
        title: "Automation ID",
        placeholder: "aut_…",
        description: "The ID of the automation. It starts with aut_",
        requiredWhenShown: true,
      }),
    doubleOptOverride: z
      .enum(DOUBLE_OPT)
      .default("not_set")
      .meta({
        ...on({ automation: ["addSubscriber"] }),
        title: "Double Opt-In",
        labels: { not_set: "Publication Default", on: "On", off: "Off" },
        hints: {
          not_set: "Use the double opt-in setting of the publication",
          on: "The subscriber must confirm the email address",
          off: "The subscriber is active at once",
        },
      }),

    // tier
    expandTier: z
      .array(z.enum(TIER_EXPAND))
      .default([])
      .meta({
        ...on({ tier: ["getAll"] }),
        title: "Expand",
        labels: { stats: "Stats", prices: "Prices" },
        hints: { stats: "Add the stats of the tier", prices: "Add the prices of the tier" },
      }),

    // lists
    returnAll: z.boolean().default(false).meta(isList),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(50)
      .meta({
        showWhen: isList.showWhen.map((rule) => ({ ...rule, returnAll: [false] })),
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

export type BeehiivConfig = z.output<typeof beehiivConfig>;
