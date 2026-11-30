// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the Ghost Admin API and Content API.

export const SOURCES = ["adminApi", "contentApi"] as const;
export type Source = (typeof SOURCES)[number];

export const RESOURCES = [
  "post",
  "page",
  "author",
  "tag",
  "tier",
  "settings",
  "newsletter",
  "offer",
  "member",
  "user",
  "image",
  "site",
  "webhook",
] as const;
export type Resource = (typeof RESOURCES)[number];

/** The operations of the Admin API. */
export const ADMIN_OPERATIONS_OF = {
  post: ["create", "get", "getAll", "update", "delete", "copy"],
  page: ["create", "get", "getAll", "update", "delete", "copy"],
  tag: ["create", "get", "getAll", "update", "delete"],
  tier: ["create", "get", "getAll", "update"],
  newsletter: ["create", "get", "getAll", "update"],
  offer: ["create", "get", "getAll", "update"],
  member: ["create", "get", "getAll", "update", "delete"],
  user: ["get", "getAll"],
  image: ["upload"],
  site: ["get"],
  webhook: ["create", "update", "delete"],
} as const satisfies Partial<Record<Resource, readonly string[]>>;

/** The operations of the Content API. It only reads. */
export const CONTENT_OPERATIONS_OF = {
  post: ["get", "getAll"],
  page: ["get", "getAll"],
  author: ["get", "getAll"],
  tag: ["get", "getAll"],
  tier: ["getAll"],
  settings: ["get"],
} as const satisfies Partial<Record<Resource, readonly string[]>>;

const OPERATIONS = ["create", "get", "getAll", "update", "delete", "copy", "upload"] as const;

/** The resources that Ghost can find by ID or by slug. */
const SLUG_RESOURCES = ["post", "page", "tag", "author", "user"] as const;
const LIST_RESOURCES = [
  "post",
  "page",
  "author",
  "tag",
  "tier",
  "newsletter",
  "offer",
  "member",
  "user",
] as const;

type Choice = readonly [value: string, label: string, hint: string];

/** The values, labels, and hints of a select from one list. */
const pick = (choices: readonly Choice[]) => ({
  values: choices.map((choice) => choice[0]) as [string, ...string[]],
  meta: {
    labels: Object.fromEntries(choices.map(([value, label]) => [value, label])),
    hints: Object.fromEntries(choices.map(([value, , hint]) => [value, hint])),
  },
});

/** The webhook events of Ghost. */
export const WEBHOOK_EVENTS = [
  ["site.changed", "Site Changed", "Any part of the site data changed"],
  ["post.added", "Post Added", "A post was created"],
  ["post.deleted", "Post Deleted", "A post was deleted"],
  ["post.edited", "Post Edited", "A post changed"],
  ["post.published", "Post Published", "A post was published"],
  ["post.published.edited", "Published Post Edited", "A published post changed"],
  ["post.unpublished", "Post Unpublished", "A published post became a draft"],
  ["post.scheduled", "Post Scheduled", "A post was scheduled"],
  ["post.unscheduled", "Post Unscheduled", "A scheduled post became a draft"],
  ["post.rescheduled", "Post Rescheduled", "The time of a scheduled post changed"],
  ["page.added", "Page Added", "A page was created"],
  ["page.deleted", "Page Deleted", "A page was deleted"],
  ["page.edited", "Page Edited", "A page changed"],
  ["page.published", "Page Published", "A page was published"],
  ["page.published.edited", "Published Page Edited", "A published page changed"],
  ["page.unpublished", "Page Unpublished", "A published page became a draft"],
  ["page.scheduled", "Page Scheduled", "A page was scheduled"],
  ["page.unscheduled", "Page Unscheduled", "A scheduled page became a draft"],
  ["page.rescheduled", "Page Rescheduled", "The time of a scheduled page changed"],
  ["tag.added", "Tag Added", "A tag was created"],
  ["tag.edited", "Tag Edited", "A tag changed"],
  ["tag.deleted", "Tag Deleted", "A tag was deleted"],
  ["post.tag.attached", "Tag Added To Post", "A tag was added to a post"],
  ["post.tag.detached", "Tag Removed From Post", "A tag was removed from a post"],
  ["page.tag.attached", "Tag Added To Page", "A tag was added to a page"],
  ["page.tag.detached", "Tag Removed From Page", "A tag was removed from a page"],
  ["member.added", "Member Added", "A member was created"],
  ["member.edited", "Member Edited", "A member changed"],
  ["member.deleted", "Member Deleted", "A member was deleted"],
] as const satisfies readonly Choice[];

export const EVENTS = pick(WEBHOOK_EVENTS);

const STATUS = pick([
  ["draft", "Draft", "Keep the item as a draft. Use it also to unpublish"],
  ["published", "Published", "Publish the item now"],
  ["scheduled", "Scheduled", "Publish the item at the time in Published At"],
]);
const CONTENT_FORMAT = pick([
  ["html", "HTML", "The content is HTML. The request has source=html"],
  ["lexical", "Lexical", "The content is a Lexical JSON string, the native format of Ghost"],
]);
const POST_VISIBILITY = pick([
  ["public", "Public", "Everyone can read the item"],
  ["members", "Members", "Only members can read the item"],
  ["paid", "Paid Members", "Only paid members can read the item"],
  ["tiers", "Specific Tiers", "Only members of chosen tiers can read the item"],
]);
const TAG_VISIBILITY = pick([
  ["public", "Public", "The tag is shown on the site"],
  ["internal", "Internal", "The tag is for staff only. Its name starts with #"],
]);
const TIER_VISIBILITY = pick([
  ["public", "Public", "The tier is shown on the site"],
  ["none", "None", "The tier is hidden"],
]);
const REPLY_TO = pick([
  ["newsletter", "Newsletter", "Replies go to the sender address of the newsletter"],
  ["support", "Support", "Replies go to the support address of the site"],
]);
const NEWSLETTER_STATUS = pick([
  ["active", "Active", "The newsletter can send emails"],
  ["archived", "Archived", "The newsletter is hidden and cannot send emails"],
]);
const NEWSLETTER_VISIBILITY = pick([
  ["members", "Members", "Members can subscribe to the newsletter"],
  ["paid", "Paid Members", "Only paid members can subscribe to the newsletter"],
]);
const OFFER_TYPE = pick([
  ["percent", "Percent", "The amount is a percent of the price"],
  ["fixed", "Fixed", "The amount is a fixed sum in the smallest unit of the currency"],
  ["trial", "Free Trial", "The amount is a number of free days"],
]);
const OFFER_CADENCE = pick([
  ["month", "Monthly", "The offer is for the monthly price of the tier"],
  ["year", "Yearly", "The offer is for the yearly price of the tier"],
]);
const OFFER_DURATION = pick([
  ["once", "Once", "The discount is for the first payment"],
  ["forever", "Forever", "The discount is for all payments"],
  ["repeating", "Repeating", "The discount is for a number of months"],
]);
const OFFER_STATUS = pick([
  ["active", "Active", "Members can use the offer"],
  ["archived", "Archived", "Members cannot use the offer"],
]);
const FORMATS = pick([
  ["html", "HTML", "Add the content as HTML"],
  ["plaintext", "Plain Text", "Add the content as plain text"],
  ["lexical", "Lexical", "Add the content as Lexical JSON. The Admin API only"],
]);
const IMAGE_SOURCE = pick([
  ["binary", "Binary Data", "Use a file from the binary data of the input"],
  ["url", "URL", "Download the file from an address and upload it"],
]);
const IMAGE_PURPOSE = pick([
  ["image", "Image", "An image for a post, a page, or the site"],
  ["profile_image", "Profile Image", "A profile image of a user. It is a square"],
  ["icon", "Icon", "The icon of the site. It is a square, a PNG, or an ICO file"],
]);
const IDENTIFY_BY = pick([
  ["id", "ID", "Use the ID of the item"],
  ["slug", "Slug", "Use the slug of the item"],
]);

type Operations = { [R in Resource]?: readonly string[] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

const isList = on(Object.fromEntries(LIST_RESOURCES.map((name) => [name, ["getAll"]])));
const isGet = on({
  post: ["get", "getAll"],
  page: ["get", "getAll"],
  author: ["get", "getAll"],
  tag: ["get", "getAll"],
  tier: ["get", "getAll"],
  newsletter: ["get", "getAll"],
  offer: ["get", "getAll"],
  member: ["get", "getAll"],
  user: ["get", "getAll"],
});
const isContentItem = on({ post: ["create", "update"], page: ["create", "update"] });

const num = (title: string, description: string) =>
  z.number().int().min(0).meta({ title, description });

export const ghostConfig = z
  .object({
    source: z
      .enum(SOURCES)
      .default("adminApi")
      .meta({
        title: "API",
        labels: { adminApi: "Admin API", contentApi: "Content API" },
        hints: {
          adminApi: "Read and write all data. It needs an Admin API key",
          contentApi: "Read published content only. It needs a Content API key",
        },
      }),
    resource: z
      .enum(RESOURCES)
      .default("post")
      .meta({
        labels: {
          post: "Post",
          page: "Page",
          author: "Author",
          tag: "Tag",
          tier: "Tier",
          settings: "Settings",
          newsletter: "Newsletter",
          offer: "Offer",
          member: "Member",
          user: "User",
          image: "Image",
          site: "Site",
          webhook: "Webhook",
        },
        hints: {
          post: "Create, get, list, change, copy, or delete a post",
          page: "Create, get, list, change, copy, or delete a page",
          author: "Get an author. The Content API only",
          tag: "Create, get, list, change, or delete a tag",
          tier: "Create, get, list, or change a membership tier",
          settings: "Get the public settings of the site. The Content API only",
          newsletter: "Create, get, list, or change a newsletter. The Admin API only",
          offer: "Create, get, list, or change an offer. The Admin API only",
          member: "Create, get, list, change, or delete a member. The Admin API only",
          user: "Get a staff user. The Admin API only",
          image: "Upload an image. The Admin API only",
          site: "Get the title, the address, and the version of the site",
          webhook: "Create, change, or delete a webhook. The Admin API only",
        },
      }),
    operation: z
      .enum(OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          getAll: "Get Many",
          update: "Update",
          delete: "Delete",
          copy: "Copy",
          upload: "Upload",
        },
        hints: {
          create: "Create a new item",
          get: "Get one item by its ID or slug",
          getAll: "Get many items",
          update: "Change an item",
          delete: "Delete an item. This cannot be undone",
          copy: "Make a draft copy of an item",
          upload: "Upload a file",
        },
      }),

    identifyBy: z
      .enum(IDENTIFY_BY.values)
      .default("id")
      .meta({
        ...on({ post: ["get"], page: ["get"], tag: ["get"], author: ["get"], user: ["get"] }),
        title: "Find By",
        ...IDENTIFY_BY.meta,
      }),
    itemId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          {
            resource: ["post", "page", "tag", "author", "user"],
            operation: ["get"],
            identifyBy: ["id"],
          },
          { resource: ["post", "page"], operation: ["update", "delete", "copy"] },
          { resource: ["tag", "member"], operation: ["update", "delete"] },
          { resource: ["tier", "newsletter", "offer"], operation: ["get", "update"] },
          { resource: ["member"], operation: ["get"] },
          { resource: ["webhook"], operation: ["update", "delete"] },
        ],
        title: "ID",
        description: "The ID of the item",
        requiredWhenShown: true,
      }),
    slug: z
      .string()
      .optional()
      .meta({
        showWhen: SLUG_RESOURCES.map((resource) => ({
          resource: [resource],
          operation: ["get"],
          identifyBy: ["slug"],
        })),
        description: "The slug of the item",
        requiredWhenShown: true,
      }),

    // post and page
    title: z
      .string()
      .optional()
      .meta({
        ...isContentItem,
        description: "The title. Create needs it",
        requiredWhen: { operation: ["create"] },
      }),
    content: z
      .string()
      .optional()
      .meta({
        ...isContentItem,
        description: "The content. Use the format in Content Format",
      }),
    contentFormat: z
      .enum(CONTENT_FORMAT.values)
      .default("html")
      .meta({ ...isContentItem, title: "Content Format", ...CONTENT_FORMAT.meta }),
    status: z
      .enum(STATUS.values)
      .optional()
      .meta({ ...isContentItem, ...STATUS.meta }),
    updatedAt: z
      .string()
      .optional()
      .meta({
        ...on({ post: ["update"], page: ["update"] }),
        title: "Updated At",
        placeholder: "2024-01-01T00:00:00.000Z",
        description:
          "The updated_at value of the item. Ghost needs it to find a change by another person. Empty means that the node gets the item first",
      }),
    postFields: z
      .object({
        slug: z.string().meta({ description: "The slug of the item" }),
        tags: z.string().meta({
          title: "Tags",
          description: "Names of tags, with commas between. A tag that does not exist is made",
        }),
        authors: z.string().meta({
          description: "Emails of authors, with commas between. The default is the owner",
        }),
        featured: z.boolean().meta({ description: "Mark the item as featured" }),
        visibility: z.enum(POST_VISIBILITY.values).meta(POST_VISIBILITY.meta),
        customExcerpt: z.string().meta({ title: "Excerpt", description: "A short summary" }),
        featureImage: z.string().meta({
          title: "Feature Image",
          description: "The address of the feature image",
        }),
        featureImageAlt: z.string().meta({ title: "Feature Image Alt Text" }),
        featureImageCaption: z.string().meta({ title: "Feature Image Caption" }),
        publishedAt: z.string().meta({
          title: "Published At",
          placeholder: "2024-01-01T09:00:00.000Z",
          description: "The time to publish. Use it with the status Scheduled",
        }),
        metaTitle: z.string().meta({ title: "Meta Title" }),
        metaDescription: z.string().meta({ title: "Meta Description" }),
        canonicalUrl: z.string().meta({ title: "Canonical URL" }),
        customTemplate: z.string().meta({
          title: "Custom Template",
          description: "The name of a template of the theme",
        }),
        codeinjectionHead: z.string().meta({ title: "Header Code" }),
        codeinjectionFoot: z.string().meta({ title: "Footer Code" }),
        newsletter: z.string().meta({
          title: "Newsletter Slug",
          description:
            "Send the item as an email to this newsletter when it is published. The newsletter must be active",
        }),
        emailSegment: z.string().meta({
          title: "Email Segment",
          placeholder: "all",
          description:
            "Who gets the email: all, status:free, status:-free, or a member filter. The default is all",
        }),
        saveRevision: z.boolean().meta({
          title: "Save Revision",
          description: "Save a revision of the item when it changes",
        }),
      })
      .partial()
      .default({})
      .meta({ ...isContentItem, title: "Additional Fields" }),

    // shared by tag, tier, newsletter, offer, member, webhook
    name: z
      .string()
      .optional()
      .meta({
        ...on({
          tag: ["create", "update"],
          tier: ["create", "update"],
          newsletter: ["create", "update"],
          offer: ["create", "update"],
          member: ["create", "update"],
          webhook: ["create", "update"],
        }),
        description: "The name. Create needs it for a tag, a tier, a newsletter, and an offer",
        requiredWhen: { operation: ["create"] },
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...on({ member: ["create", "update"] }),
        placeholder: "ada@example.com",
        description: "The email address. Create needs it",
        requiredWhen: { operation: ["create"] },
      }),

    // tag
    tagFields: z
      .object({
        slug: z.string(),
        description: z.string(),
        featureImage: z.string().meta({ title: "Feature Image" }),
        visibility: z.enum(TAG_VISIBILITY.values).meta(TAG_VISIBILITY.meta),
        accentColor: z.string().meta({ title: "Accent Color", placeholder: "#15171A" }),
        metaTitle: z.string().meta({ title: "Meta Title" }),
        metaDescription: z.string().meta({ title: "Meta Description" }),
        canonicalUrl: z.string().meta({ title: "Canonical URL" }),
      })
      .partial()
      .default({})
      .meta({ ...on({ tag: ["create", "update"] }), title: "Additional Fields" }),

    // tier
    tierFields: z
      .object({
        description: z.string(),
        visibility: z.enum(TIER_VISIBILITY.values).meta(TIER_VISIBILITY.meta),
        welcomePageUrl: z.string().meta({ title: "Welcome Page URL" }),
        benefits: z.string().meta({ description: "Benefits, with commas between" }),
        currency: z.string().meta({ placeholder: "usd", description: "A currency code" }),
        monthlyPrice: num(
          "Monthly Price",
          "In the smallest unit of the currency, for example cents",
        ),
        yearlyPrice: num("Yearly Price", "In the smallest unit of the currency, for example cents"),
        trialDays: num("Trial Days", "The number of free days"),
        active: z.boolean().meta({ description: "Turn the tier on or off" }),
      })
      .partial()
      .default({})
      .meta({ ...on({ tier: ["create", "update"] }), title: "Additional Fields" }),

    // newsletter
    newsletterFields: z
      .object({
        description: z.string(),
        senderName: z.string().meta({ title: "Sender Name" }),
        senderEmail: z.string().meta({
          title: "Sender Email",
          description: "A new address needs a confirmation by email",
        }),
        senderReplyTo: z.enum(REPLY_TO.values).meta({ title: "Reply To", ...REPLY_TO.meta }),
        status: z.enum(NEWSLETTER_STATUS.values).meta(NEWSLETTER_STATUS.meta),
        visibility: z.enum(NEWSLETTER_VISIBILITY.values).meta(NEWSLETTER_VISIBILITY.meta),
        subscribeOnSignup: z.boolean().meta({
          title: "Subscribe On Signup",
          description: "New members subscribe to the newsletter at once",
        }),
        sortOrder: num("Sort Order", "The place of the newsletter in the list"),
        footerContent: z.string().meta({ title: "Footer Content", description: "HTML" }),
        showBadge: z.boolean().meta({ title: "Show Badge", description: "Show the Ghost badge" }),
        optInExisting: z.boolean().meta({
          title: "Subscribe Existing Members",
          description: "On create: subscribe all members to the new newsletter",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ newsletter: ["create", "update"] }), title: "Additional Fields" }),

    // offer
    offerFields: z
      .object({
        code: z.string().meta({ description: "The code for the link of the offer" }),
        displayTitle: z.string().meta({ title: "Display Title" }),
        displayDescription: z.string().meta({ title: "Display Description" }),
        status: z.enum(OFFER_STATUS.values).meta(OFFER_STATUS.meta),
      })
      .partial()
      .default({})
      .meta({ ...on({ offer: ["create", "update"] }), title: "Additional Fields" }),
    // Ghost cannot change these fields of an offer after create.
    offerCreateFields: z
      .object({
        type: z.enum(OFFER_TYPE.values).meta(OFFER_TYPE.meta),
        amount: num("Amount", "A percent, a sum in the smallest unit of the currency, or days"),
        cadence: z.enum(OFFER_CADENCE.values).meta(OFFER_CADENCE.meta),
        duration: z.enum(OFFER_DURATION.values).meta(OFFER_DURATION.meta),
        durationInMonths: num("Duration In Months", "For the duration Repeating"),
        currency: z.string().meta({ placeholder: "usd", description: "For the type Fixed" }),
        tierId: z.string().meta({ title: "Tier ID", description: "The tier of the offer" }),
      })
      .partial()
      .default({})
      .meta({ ...on({ offer: ["create"] }), title: "Create Fields" }),

    // member
    memberFields: z
      .object({
        note: z.string(),
        labels: z.string().meta({
          description: "Names of labels, with commas between. A label that does not exist is made",
        }),
        newsletters: z.string().meta({
          description: "IDs of newsletters, with commas between",
        }),
        subscribed: z.boolean().meta({
          description: "Subscribe the member to the default newsletters",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ member: ["create", "update"] }), title: "Additional Fields" }),

    // image
    imageSource: z
      .enum(IMAGE_SOURCE.values)
      .default("binary")
      .meta({ ...on({ image: ["upload"] }), title: "Image From", ...IMAGE_SOURCE.meta }),
    binaryPropertyName: z
      .string()
      .default("data")
      .meta({
        showWhen: { resource: ["image"], operation: ["upload"], imageSource: ["binary"] },
        title: "Binary Property",
        description: "The property of `binary` in the input that holds the file",
      }),
    imageUrl: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["image"], operation: ["upload"], imageSource: ["url"] },
        title: "Image URL",
        description: "The address of the image to download",
        requiredWhenShown: true,
      }),
    fileName: z
      .string()
      .optional()
      .meta({
        ...on({ image: ["upload"] }),
        title: "File Name",
        description: "The name of the file, with the extension. Empty means the name in the data",
      }),
    purpose: z
      .enum(IMAGE_PURPOSE.values)
      .default("image")
      .meta({ ...on({ image: ["upload"] }), ...IMAGE_PURPOSE.meta }),
    ref: z
      .string()
      .optional()
      .meta({
        ...on({ image: ["upload"] }),
        title: "Reference",
        description: "A text that Ghost gives back in the answer. Use it to match the file",
      }),

    // webhook
    webhookEvent: z
      .enum(EVENTS.values)
      .optional()
      .meta({
        ...on({ webhook: ["create", "update"] }),
        title: "Event",
        ...EVENTS.meta,
        requiredWhen: { operation: ["create"] },
      }),
    targetUrl: z
      .string()
      .optional()
      .meta({
        ...on({ webhook: ["create", "update"] }),
        title: "Target URL",
        placeholder: "https://example.com/hook",
        description: "Ghost sends the event to this address. Create needs it",
        requiredWhen: { operation: ["create"] },
      }),
    webhookFields: z
      .object({
        secret: z.string().meta({
          description: "Ghost signs each request with this secret",
        }),
        apiVersion: z.string().meta({
          title: "API Version",
          placeholder: "v5",
          description: "The version of the data that Ghost sends",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ webhook: ["create", "update"] }), title: "Additional Fields" }),

    // get and list
    getOptions: z
      .object({
        include: z.string().meta({
          description:
            "Extra data, with commas between. Posts and pages: authors, tags. Tiers: monthly_price, yearly_price, benefits. Members: newsletters, labels, tiers. Users: count.posts, roles",
        }),
        fields: z.string().meta({
          description: "Only these fields, with commas between. Do not use it with Include",
        }),
        formats: z.array(z.enum(FORMATS.values)).meta({
          description: "For posts and pages: the formats of the content",
          ...FORMATS.meta,
        }),
      })
      .partial()
      .default({})
      .meta({ ...isGet, title: "Options" }),
    listOptions: z
      .object({
        filter: z.string().meta({
          placeholder: "tag:news+featured:true",
          description: "A filter in NQL, the filter language of Ghost",
        }),
        order: z.string().meta({
          placeholder: "published_at desc",
          description: "The sort order, for example published_at desc",
        }),
      })
      .partial()
      .default({})
      .meta({ ...isList, title: "List Options" }),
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
    const table: Partial<Record<Resource, readonly string[]>> =
      config.source === "adminApi" ? ADMIN_OPERATIONS_OF : CONTENT_OPERATIONS_OF;
    const operations = table[config.resource];
    if (!operations) {
      context.addIssue({
        code: "custom",
        path: ["resource"],
        message: `"${config.resource}" is not a resource of the ${config.source === "adminApi" ? "Admin" : "Content"} API`,
      });
    } else if (!operations.includes(config.operation)) {
      context.addIssue({
        code: "custom",
        path: ["operation"],
        message: `"${config.operation}" is not an operation of "${config.resource}" in the ${config.source === "adminApi" ? "Admin" : "Content"} API`,
      });
    }
  });

export type GhostConfig = z.output<typeof ghostConfig>;
