// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the MailCheap REST API.

export const RESOURCES = [
  "campaign",
  "contact",
  "segment",
  "author",
  "newsletter",
  "automation",
  "image",
  "domain",
] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  campaign: [
    "create",
    "get",
    "getAll",
    "update",
    "delete",
    "duplicate",
    "sendTest",
    "schedule",
    "unschedule",
    "send",
    "sendMore",
    "pause",
    "resume",
    "getReport",
    "getRecipients",
  ],
  contact: ["create", "get", "getAll", "update", "updateStatus", "delete", "addTags", "removeTags"],
  segment: ["create", "get", "getAll", "update", "delete", "count"],
  author: ["create", "getAll", "update", "delete"],
  newsletter: ["get", "getAll"],
  automation: ["get", "getAll", "turnOn", "turnOff", "addContact", "removeContact"],
  image: ["upload", "getAll"],
  domain: ["getAll", "add", "check", "remove"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const CAMPAIGN_STATUSES = ["draft", "scheduled", "sending", "paused", "sent"] as const;
export const CONTACT_STATUSES = [
  "active",
  "pending",
  "unsubscribed",
  "bounced",
  "complained",
  "dormant",
] as const;
export const SET_STATUSES = ["active", "dormant", "unsubscribed"] as const;
export const FORMATS = ["markdown", "rich", "html"] as const;
export const PUBLISH_TO = ["both", "email", "web"] as const;
export const RECIPIENT_FILTERS = [
  "all",
  "opened",
  "clicked",
  "unopened",
  "undelivered",
  "bounced",
  "unsubscribed",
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
  campaign: ["getAll", "getRecipients"],
  contact: ["getAll"],
  segment: ["getAll"],
  author: ["getAll"],
  newsletter: ["getAll"],
  automation: ["getAll"],
  image: ["getAll"],
  domain: ["getAll"],
});

export const mailcheapConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("campaign")
      .meta({
        labels: {
          campaign: "Campaign",
          contact: "Contact",
          segment: "Segment",
          author: "Author",
          newsletter: "Newsletter",
          automation: "Automation",
          image: "Image",
          domain: "Domain",
        },
        hints: {
          campaign: "Write, schedule, send, and read the report of an issue",
          contact: "Add, change, tag, and delete the subscribers of a newsletter",
          segment: "A group of contacts that match some conditions",
          author: "The person that an issue shows as its writer",
          newsletter: "Read your newsletters",
          automation: "Read automations, turn them on or off, and add or remove people",
          image: "Upload images and list them",
          domain: "Sender domains and their DNS check",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getAll")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          getAll: "Get Many",
          update: "Update",
          delete: "Delete",
          duplicate: "Duplicate",
          sendTest: "Send Test",
          schedule: "Schedule",
          unschedule: "Unschedule",
          send: "Send",
          sendMore: "Send to More Contacts",
          pause: "Pause",
          resume: "Resume",
          getReport: "Get Report",
          getRecipients: "Get Recipients",
          updateStatus: "Update Status",
          addTags: "Add Tags",
          removeTags: "Remove Tags",
          count: "Count Contacts",
          turnOn: "Turn On",
          turnOff: "Turn Off",
          addContact: "Add Contact",
          removeContact: "Remove Contact",
          upload: "Upload",
          add: "Add",
          check: "Check DNS",
          remove: "Remove",
        },
        hints: {
          create: "Create a new item",
          get: "Get one item by its ID",
          getAll: "Get many items",
          update: "Change an item",
          delete: "Delete an item. You cannot undo this",
          duplicate: "Make a new draft from a campaign",
          sendTest: "Send a test email of a campaign",
          schedule: "Send a draft at a time. You cannot recall the emails",
          unschedule: "Cancel a scheduled send",
          send: "Send a draft now. You cannot recall the emails",
          sendMore: "Send a capped campaign to contacts that did not get it",
          pause: "Stop a campaign that is sending",
          resume: "Send the rest of a paused campaign",
          getReport: "Delivery, open, and click numbers of a sent campaign",
          getRecipients: "Who got a campaign, and what happened",
          updateStatus: "Make a contact active, dormant, or unsubscribed",
          addTags: "Add tags to many contacts",
          removeTags: "Remove tags from many contacts",
          count: "Count the contacts that some conditions match",
          turnOn: "People enter the automation and get its emails",
          turnOff: "Nobody new enters the automation",
          addContact: "Put a contact in an automation",
          removeContact: "Take a contact out of an automation",
          upload: "Upload an image from binary data or from a URL",
          add: "Add a domain to send from",
          check: "Check the DNS records of a domain",
          remove: "Remove a domain",
        },
      }),

    newsletter: z
      .string()
      .optional()
      .meta({
        ...on({
          campaign: ["create", "getAll"],
          contact: [
            "create",
            "get",
            "getAll",
            "update",
            "updateStatus",
            "delete",
            "addTags",
            "removeTags",
          ],
          segment: ["create", "getAll", "count"],
          author: ["create", "getAll"],
          automation: ["getAll"],
        }),
        title: "Newsletter",
        description:
          "A newsletter ID or slug. Empty: the default of MailCheap, which is the first newsletter of the account (all newsletters for a list)",
      }),
    newsletterId: z
      .string()
      .optional()
      .meta({
        ...on({ newsletter: ["get"] }),
        title: "Newsletter ID or Slug",
        requiredWhenShown: true,
      }),

    // IDs
    campaignId: z
      .string()
      .optional()
      .meta({
        ...on({
          campaign: [
            "get",
            "update",
            "delete",
            "duplicate",
            "sendTest",
            "schedule",
            "unschedule",
            "send",
            "sendMore",
            "pause",
            "resume",
            "getReport",
            "getRecipients",
          ],
        }),
        title: "Campaign ID",
        requiredWhenShown: true,
      }),
    contactId: z
      .string()
      .optional()
      .meta({
        ...on({
          contact: ["get", "update", "updateStatus", "delete"],
          automation: ["addContact", "removeContact"],
        }),
        title: "Contact ID or Email",
        description: "The ID of the contact, or the email address",
        requiredWhenShown: true,
      }),
    segmentId: z
      .string()
      .optional()
      .meta({
        ...on({ segment: ["get", "update", "delete"] }),
        title: "Segment ID",
        requiredWhenShown: true,
      }),
    authorId: z
      .string()
      .optional()
      .meta({
        ...on({ author: ["update", "delete"] }),
        title: "Author ID",
        requiredWhenShown: true,
      }),
    automationId: z
      .string()
      .optional()
      .meta({
        ...on({
          automation: ["get", "turnOn", "turnOff", "addContact", "removeContact"],
        }),
        title: "Automation ID",
        requiredWhenShown: true,
      }),
    domainId: z
      .string()
      .optional()
      .meta({
        ...on({ domain: ["check", "remove"] }),
        title: "Domain ID",
        requiredWhenShown: true,
      }),

    // campaign
    subject: z
      .string()
      .optional()
      .meta({
        ...on({ campaign: ["create", "update"] }),
        description:
          "The subject line. At most 200 characters. {{first_name}} prints the first name of each reader. {{first_name|friend}} gives a fallback",
      }),
    format: z
      .enum(FORMATS)
      .default("markdown")
      .meta({
        ...on({ campaign: ["create", "update"] }),
        labels: { markdown: "Markdown", rich: "Rich (HTML fragment)", html: "Full HTML" },
        hints: {
          markdown: "Markdown in the design of the newsletter",
          rich: "An HTML fragment in the design of the newsletter",
          html: "A complete HTML email that MailCheap sends as it is",
        },
      }),
    content: z
      .string()
      .optional()
      .meta({
        ...on({ campaign: ["create", "update"] }),
        ui: "code",
        description:
          "The body in the chosen format. At most 500 KB. Merge tags work as in the subject",
      }),
    additionalFields: z
      .object({
        previewText: z.string().max(300).meta({
          description: "The text that inbox apps show after the subject. At most 300 characters",
        }),
        publishTo: z.enum(PUBLISH_TO).meta({
          labels: { both: "Email and Website", email: "Email Only", web: "Website Only" },
          hints: {
            both: "Send to the contacts and publish on the website",
            email: "Send to the contacts. Do not publish",
            web: "Publish on the website. No email goes out",
          },
        }),
        segmentId: z.string().meta({
          title: "Segment ID",
          description: "Send only to the contacts of this segment. Empty: all active contacts",
        }),
        authorId: z.string().meta({
          title: "Author ID",
          description: "The writer of the issue. Empty: the default author of the newsletter",
        }),
        archiveSlug: z.string().meta({
          title: "Archive Slug",
          description: "The path of the page of the issue. Only when you create a campaign",
        }),
        revision: z.number().int().min(0).meta({
          description:
            "The revision of the draft that you changed. MailCheap fails the update when the draft is newer. Only when you update a campaign",
        }),
      })
      .partial()
      .default({})
      .meta({
        ...on({ campaign: ["create", "update"] }),
        title: "Additional Fields",
      }),
    sendOptions: z
      .object({
        audienceLimit: z.number().int().min(1).meta({
          description:
            "Send to this number of contacts at most, the most engaged first. Use Send to More Contacts for the rest",
        }),
        segmentId: z.string().meta({
          title: "Segment ID",
          description: "Send only to the contacts of this segment",
        }),
        timeZone: z.string().meta({
          description:
            "An IANA time zone, such as America/Chicago. Only for Schedule. It sets the clock of a time without an offset",
        }),
        checkTips: z.boolean().meta({
          description:
            "On: stop and return the tips of the content check, when there are tips. Do not send",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ campaign: ["send", "schedule"] }), title: "Options" }),
    scheduledAt: z
      .string()
      .optional()
      .meta({
        ...on({ campaign: ["schedule"] }),
        title: "Send At",
        description:
          "An ISO 8601 date and time, at least one minute ahead, such as 2026-10-20T09:00. Without an offset, the Time Zone option sets the clock. Otherwise it is UTC",
        requiredWhenShown: true,
      }),
    additional: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on({ campaign: ["sendMore"] }),
        title: "Additional Contacts",
        description: "How many more contacts. Empty: everyone that did not get the campaign",
      }),
    testOptions: z
      .object({
        to: z.string().meta({
          title: "To",
          description:
            "Email addresses with commas between, at most 5. Empty: the saved test addresses, or the owner of the account",
        }),
        saveAsDefault: z.boolean().meta({
          description: "Use these addresses for the next tests",
        }),
        contact: z.string().meta({
          title: "Read As Contact",
          description: "A contact ID or email. The test shows the email as this contact sees it",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ campaign: ["sendTest"] }), title: "Options" }),
    recipientFilter: z
      .enum(RECIPIENT_FILTERS)
      .default("all")
      .meta({
        ...on({ campaign: ["getRecipients"] }),
        title: "Filter",
      }),

    // contact
    email: z
      .string()
      .optional()
      .meta({
        ...on({ contact: ["create"] }),
        description: "The email address of the subscriber",
        requiredWhenShown: true,
      }),
    contacts: z
      .string()
      .optional()
      .meta({
        ...on({ contact: ["addTags", "removeTags"] }),
        title: "Contacts",
        description: "Contact IDs or email addresses with commas between. At most 1000",
        requiredWhenShown: true,
      }),
    tags: z
      .string()
      .optional()
      .meta({
        ...on({ contact: ["addTags", "removeTags"] }),
        description: "Tags with commas between. At most 10. MailCheap makes them lowercase",
        requiredWhenShown: true,
      }),
    status: z
      .enum(SET_STATUSES)
      .default("active")
      .meta({
        ...on({ contact: ["updateStatus"] }),
        labels: { active: "Active", dormant: "Dormant", unsubscribed: "Unsubscribed" },
      }),
    consent: z
      .boolean()
      .default(false)
      .meta({
        ...on({ contact: ["updateStatus"] }),
        description:
          "On when the person asked for it. MailCheap needs it to resubscribe a person or to make a pending contact active",
      }),
    contactFields: z
      .object({
        firstName: z.string().meta({
          description: "The first name that {{first_name}} prints. Empty text removes it on update",
        }),
        tags: z.string().meta({
          description:
            "Tags with commas between, at most 50. On update, they replace the tags of the contact",
        }),
        fields: z.string().meta({
          title: "Custom Fields",
          ui: "code",
          description:
            'A JSON object with the values of your fields, by key, such as {"company":"Acme"}. On update, null removes a value',
        }),
        source: z.string().meta({
          description: "Where the person signed up. Default: api. Only when you create a contact",
        }),
        resubscribe: z.boolean().meta({
          description:
            "Bring back a contact that unsubscribed or went dormant. Only when you create a contact",
        }),
        ip: z.string().meta({
          title: "IP Address",
          description: "The IP address of the visitor. Only when you create a contact",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ contact: ["create", "update"] }), title: "Additional Fields" }),

    // segment, author, domain
    name: z
      .string()
      .optional()
      .meta({
        ...on({ segment: ["create", "update"], author: ["create", "update"] }),
        description: "At most 60 characters",
        requiredWhen: { operation: ["create"] },
      }),
    match: z
      .enum(["all", "any"])
      .default("all")
      .meta({
        ...on({ segment: ["create", "update", "count"] }),
        labels: { all: "All Conditions", any: "Any Condition" },
      }),
    conditions: z
      .string()
      .optional()
      .meta({
        ...on({ segment: ["create", "update", "count"] }),
        ui: "code",
        description:
          'A JSON array, at most 10 conditions, such as [{"field":"tags","op":"has","value":"vip"}]. Each has "field", "op", and "value". Ops: within, not_within, never, at_least, less_than, before, since, is, is_not, contains, ends_with, has, has_not, is_set, not_set',
        requiredWhen: { operation: ["create", "count"] },
      }),
    authorFields: z
      .object({
        email: z.string().meta({ description: "The address for replies to their issues" }),
        imageUrl: z.string().meta({
          title: "Image URL",
          description: "An https:// URL of their picture. Use the URL that Upload Image gives",
        }),
        showOnWeb: z.boolean().meta({ title: "Show on Website" }),
        showInEmails: z.boolean().meta({ title: "Show in Emails" }),
        isDefault: z.boolean().meta({
          title: "Default Author",
          description: "Make this author the default for new campaigns. Only when you update",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ author: ["create", "update"] }), title: "Additional Fields" }),
    domain: z
      .string()
      .optional()
      .meta({
        ...on({ domain: ["add"] }),
        description: "A domain, such as example.com. An email address or a link works too",
        requiredWhenShown: true,
      }),

    // image
    imageSource: z
      .enum(["binary", "url"])
      .default("binary")
      .meta({
        ...on({ image: ["upload"] }),
        title: "Image From",
        labels: { binary: "Binary Data", url: "URL" },
        hints: {
          binary: "Use a file from an earlier node",
          url: "MailCheap gets the image from an https:// address",
        },
      }),
    binaryProperty: z
      .string()
      .default("data")
      .meta({
        showWhen: { resource: ["image"], operation: ["upload"], imageSource: ["binary"] },
        title: "Binary Property",
        description: "The name of the binary property of the input item that has the image",
      }),
    imageUrl: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["image"], operation: ["upload"], imageSource: ["url"] },
        title: "Image URL",
        description: "An https:// address. PNG, JPEG, GIF, or WebP",
        requiredWhenShown: true,
      }),
    fileName: z
      .string()
      .optional()
      .meta({
        ...on({ image: ["upload"] }),
        description: "A name for the stored file. Empty: the name of the binary file",
      }),

    // lists
    filters: z
      .object({
        status: z.enum(CONTACT_STATUSES).meta({ description: "Only contacts with this status" }),
        segmentId: z.string().meta({
          title: "Segment ID",
          description: "Only the contacts of this segment",
        }),
        tag: z.string().meta({ description: "Only contacts with this tag" }),
        source: z.string().meta({ description: "Only contacts from this source, such as api" }),
        signedUpSince: z.string().meta({
          title: "Signed Up Since",
          description: "A date as YYYY-MM-DD (UTC), on this day or after it",
        }),
        signedUpBefore: z.string().meta({
          title: "Signed Up Before",
          description: "A date as YYYY-MM-DD (UTC), before this day",
        }),
        search: z.string().meta({
          description:
            "Part of the email address, such as @example.com. An * stands for any characters",
        }),
      })
      .partial()
      .default({})
      .meta({
        ...on({ contact: ["getAll"] }),
        title: "Filters",
      }),
    campaignStatus: z
      .enum(CAMPAIGN_STATUSES)
      .optional()
      .meta({
        ...on({ campaign: ["getAll"] }),
        title: "Status",
        description: "Only campaigns with this status",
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
          { resource: ["campaign"], operation: ["getAll", "getRecipients"], returnAll: [false] },
          {
            resource: [
              "contact",
              "segment",
              "author",
              "newsletter",
              "automation",
              "image",
              "domain",
            ],
            operation: ["getAll"],
            returnAll: [false],
          },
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

export type MailcheapConfig = z.output<typeof mailcheapConfig>;
