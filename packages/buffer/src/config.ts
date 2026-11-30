// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// The resources follow the groups of the Buffer API reference (developers.buffer.com).
// The operation names follow the queries and mutations of the GraphQL API.

export const RESOURCES = [
  "account",
  "organization",
  "channel",
  "post",
  "idea",
  "tag",
  "contentItem",
  "note",
  "teamMember",
  "snippet",
  "template",
  "asset",
  "pinterestBoard",
  "instagramAudio",
] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  account: ["get"],
  organization: ["getAll", "getConfiguration"],
  channel: ["get", "getAll", "getDailyPostingLimits", "shortenLink"],
  post: [
    "create",
    "get",
    "getAll",
    "update",
    "delete",
    "publishNow",
    "moveInQueue",
    "getAggregatedMetrics",
  ],
  idea: ["create", "getAll", "getGroups"],
  tag: ["create", "get", "getAll", "update", "delete"],
  contentItem: [
    "create",
    "createDraft",
    "get",
    "getAll",
    "update",
    "updateDraft",
    "promoteDraft",
    "delete",
    "addPost",
    "removePost",
  ],
  note: ["create", "getAll", "update", "delete"],
  teamMember: ["getAll"],
  snippet: ["create", "getAll", "update", "delete"],
  template: ["create", "get", "getAll", "update", "delete"],
  asset: ["getAll"],
  pinterestBoard: ["create", "refresh"],
  instagramAudio: ["get", "search", "getTrending", "getCatalog", "searchCatalog"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const SHARE_MODES = ["addToQueue", "shareNext", "shareNow", "customScheduled"] as const;
export const SCHEDULING_TYPES = ["automatic", "notification"] as const;
export const POST_STATUSES = [
  "draft",
  "needs_approval",
  "scheduled",
  "sending",
  "sent",
  "error",
] as const;

/** Show a field only for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

/** The operations that need an organization ID. */
const ORGANIZATION_OPERATIONS: { resource: Resource; operations: string[] }[] = [
  { resource: "organization", operations: ["getConfiguration"] },
  { resource: "channel", operations: ["getAll"] },
  { resource: "post", operations: ["getAll", "getAggregatedMetrics"] },
  { resource: "idea", operations: ["create", "getAll", "getGroups"] },
  { resource: "tag", operations: ["create", "getAll"] },
  { resource: "contentItem", operations: ["create", "createDraft", "getAll"] },
  { resource: "teamMember", operations: ["getAll"] },
  { resource: "snippet", operations: ["create", "getAll", "update", "delete"] },
  { resource: "template", operations: ["create", "getAll"] },
  { resource: "asset", operations: ["getAll"] },
];

/** The operations that return a list with cursors. */
export const LIST_OPERATIONS: [Resource, string][] = [
  ["post", "getAll"],
  ["idea", "getAll"],
  ["tag", "getAll"],
  ["contentItem", "getAll"],
  ["note", "getAll"],
  ["teamMember", "getAll"],
  ["snippet", "getAll"],
  ["template", "getAll"],
  ["asset", "getAll"],
];

export const bufferConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("post")
      .meta({
        labels: {
          account: "Account",
          organization: "Organization",
          channel: "Channel",
          post: "Post",
          idea: "Idea",
          tag: "Tag",
          contentItem: "Content Item",
          note: "Note",
          teamMember: "Team Member",
          snippet: "Snippet",
          template: "Post Template",
          asset: "Asset",
          pinterestBoard: "Pinterest Board",
          instagramAudio: "Instagram Audio",
        },
        hints: {
          account: "Get the account of the API key",
          organization: "Get organizations and their settings",
          channel: "Get connected social channels, limits, and short links",
          post: "Create, schedule, change, publish, and delete posts, and read metrics",
          idea: "Save content ideas before they go to a channel",
          tag: "Label posts and ideas",
          contentItem: "Make posts for many channels in one call, or keep a draft",
          note: "Notes on a post or a content item",
          teamMember: "Find team members for Note mentions",
          snippet: "Saved sets of hashtags",
          template: "Reusable post templates",
          asset: "Read uploaded assets of an organization",
          pinterestBoard: "Make or refresh boards of a Pinterest channel",
          instagramAudio: "Find music and sounds for Instagram Reels",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getAll")
      .meta({
        labels: {
          get: "Get",
          getAll: "Get Many",
          create: "Create",
          update: "Update",
          delete: "Delete",
          getConfiguration: "Get Configuration",
          getDailyPostingLimits: "Get Daily Posting Limits",
          shortenLink: "Shorten Link",
          publishNow: "Publish Now",
          moveInQueue: "Move In Queue",
          getAggregatedMetrics: "Get Aggregated Metrics",
          getGroups: "Get Groups",
          createDraft: "Create Draft",
          updateDraft: "Update Draft",
          promoteDraft: "Promote Draft To Posts",
          addPost: "Add Post",
          removePost: "Remove Post",
          refresh: "Refresh",
          search: "Search",
          getTrending: "Get Trending",
          getCatalog: "Get Catalog",
          searchCatalog: "Search Catalog",
        },
        hints: {
          get: "Get one item",
          getAll: "Get all items, or use filters",
          create: "Create a new item",
          update: "Change an item",
          delete: "Delete an item",
          getConfiguration: "Get the channels and the capabilities of each service",
          getDailyPostingLimits: "Check if channels reached the posting limit",
          shortenLink: "Shorten a link with the link shortener of a channel",
          publishNow: "Send a post now, with no queue",
          moveInQueue: "Move a queued post to the top or the bottom of the queue",
          getAggregatedMetrics: "Add up post metrics for a date range",
          getGroups: "Get the idea groups of an organization",
          createDraft: "Make a content item that holds a draft with no channel",
          updateDraft: "Replace the draft of a content item",
          promoteDraft: "Turn the draft into posts for channels",
          addPost: "Add a post that exists to a content item",
          removePost: "Remove a post from a content item. The post stays",
          refresh: "Read the boards again from Pinterest",
          search: "Find audio by text",
          getTrending: "Get trending audio",
          getCatalog: "Get trending music and original sounds",
          searchCatalog: "Find music and original sounds by text",
        },
      }),

    // IDs
    organizationId: z
      .string()
      .optional()
      .meta({
        title: "Organization ID",
        showWhen: {
          resource: [...new Set(ORGANIZATION_OPERATIONS.map((entry) => entry.resource))],
          operation: [...new Set(ORGANIZATION_OPERATIONS.flatMap((entry) => entry.operations))],
        },
        description: "Use Organization Get Many to find the ID",
        requiredWhen: [
          { resource: ["organization"], operation: ["getConfiguration"] },
          { resource: ["channel", "asset"], operation: ["getAll"] },
          { resource: ["post"], operation: ["getAll", "getAggregatedMetrics"] },
          { resource: ["idea"], operation: ["create", "getAll", "getGroups"] },
          { resource: ["tag", "template"], operation: ["create", "getAll"] },
          { resource: ["contentItem"], operation: ["create", "createDraft", "getAll"] },
          { resource: ["snippet"] },
        ],
      }),
    channelId: z
      .string()
      .optional()
      .meta({
        title: "Channel ID",
        showWhen: {
          resource: ["channel", "post", "pinterestBoard", "instagramAudio", "teamMember"],
          operation: [
            "get",
            "shortenLink",
            "create",
            "refresh",
            "search",
            "getTrending",
            "getCatalog",
            "searchCatalog",
            "getAll",
          ],
        },
        description:
          "The channel. For Team Member it is optional: the members that can read Notes of the channel. Empty means the organization",
        requiredWhen: [
          { resource: ["channel"], operation: ["get", "shortenLink"] },
          { resource: ["post"], operation: ["create"] },
          { resource: ["pinterestBoard", "instagramAudio"] },
        ],
      }),
    channelIds: z
      .string()
      .optional()
      .meta({
        title: "Channel IDs",
        ...on(["channel", "post"], "getDailyPostingLimits", "getAll", "getAggregatedMetrics"),
        description: "IDs with commas between. For posts, empty means all channels",
        requiredWhen: { operation: ["getDailyPostingLimits"] },
      }),
    postId: z
      .string()
      .optional()
      .meta({
        title: "Post ID",
        showWhen: {
          resource: ["post", "note", "contentItem"],
          operation: [
            "get",
            "update",
            "delete",
            "publishNow",
            "moveInQueue",
            "create",
            "getAll",
            "addPost",
            "removePost",
          ],
        },
        description: "For a Note, set the Post ID or the Content Item ID",
        requiredWhen: [
          {
            resource: ["post"],
            operation: ["get", "update", "delete", "publishNow", "moveInQueue"],
          },
          { resource: ["contentItem"], operation: ["addPost", "removePost"] },
        ],
      }),
    contentItemId: z
      .string()
      .optional()
      .meta({
        title: "Content Item ID",
        showWhen: {
          resource: ["contentItem", "note"],
          operation: [
            "get",
            "update",
            "updateDraft",
            "promoteDraft",
            "delete",
            "addPost",
            "removePost",
            "create",
            "getAll",
          ],
        },
        requiredWhen: {
          resource: ["contentItem"],
          operation: [
            "get",
            "update",
            "updateDraft",
            "promoteDraft",
            "delete",
            "addPost",
            "removePost",
          ],
        },
      }),
    noteId: z
      .string()
      .optional()
      .meta({ ...on("note", "update", "delete"), title: "Note ID", requiredWhenShown: true }),
    tagId: z
      .string()
      .optional()
      .meta({ ...on("tag", "get", "update", "delete"), title: "Tag ID", requiredWhenShown: true }),
    snippetId: z
      .string()
      .optional()
      .meta({ ...on("snippet", "update", "delete"), title: "Snippet ID", requiredWhenShown: true }),
    templateId: z
      .string()
      .optional()
      .meta({
        ...on("template", "get", "update", "delete"),
        title: "Template ID",
        requiredWhenShown: true,
      }),
    ideaId: z
      .string()
      .optional()
      .meta({
        ...on("post", "create", "update"),
        title: "Idea ID",
        description: "Set when the post comes from an idea",
      }),
    draftId: z
      .string()
      .optional()
      .meta({
        ...on("post", "create", "update"),
        title: "Draft ID",
        description: "Set when the post comes from a draft",
      }),
    tagIds: z
      .string()
      .optional()
      .meta({
        title: "Tag IDs",
        showWhen: {
          resource: ["post", "contentItem", "idea"],
          operation: [
            "create",
            "update",
            "createDraft",
            "updateDraft",
            "promoteDraft",
            "getAll",
            "getAggregatedMetrics",
          ],
        },
        description:
          "IDs with commas between. For a list, only items with one of the tags. On update, an empty value keeps the tags of the post",
      }),
    assetIds: z
      .string()
      .optional()
      .meta({
        ...on("asset", "getAll"),
        title: "Asset IDs",
        description: "IDs with commas between. From 1 to 100 IDs",
        requiredWhenShown: true,
      }),

    // content
    text: z
      .string()
      .optional()
      .meta({
        ui: "textarea",
        showWhen: {
          resource: ["post", "contentItem", "idea", "note", "snippet"],
          operation: ["create", "update", "createDraft", "updateDraft"],
        },
        description: "The text. For a snippet, the hashtags",
        requiredWhen: { resource: ["note", "snippet"] },
      }),
    title: z
      .string()
      .optional()
      .meta({
        showWhen: {
          resource: ["contentItem", "idea", "template"],
          operation: ["create", "update", "createDraft"],
        },
        requiredWhen: { resource: ["template"], operation: ["create"] },
      }),
    name: z
      .string()
      .optional()
      .meta({
        showWhen: {
          resource: ["tag", "snippet", "pinterestBoard"],
          operation: ["create", "update"],
        },
        requiredWhenShown: true,
      }),
    color: z
      .string()
      .optional()
      .meta({
        ...on("tag", "create", "update"),
        placeholder: "#F523F1",
        description: "A hex triplet: # and six hex digits",
        requiredWhenShown: true,
      }),
    description: z
      .string()
      .optional()
      .meta({
        ...on(["pinterestBoard", "template"], "create", "update"),
        requiredWhen: { resource: ["template"], operation: ["create"] },
      }),
    emoji: z
      .string()
      .optional()
      .meta({ ...on("template", "create", "update") }),
    body: z
      .string()
      .optional()
      .meta({
        ...on("template", "create", "update"),
        ui: "textarea",
        description: "The template text. It can have {{placeholders}}",
        requiredWhen: { operation: ["create"] },
      }),
    visibility: z
      .enum(["private", "internal"])
      .optional()
      .meta({
        ...on("template", "create", "update", "getAll"),
        labels: { private: "Private", internal: "Internal" },
        hints: {
          private: "Only you can use the template",
          internal: "All members of the organization can use the template",
        },
        description: "Create: empty means Private",
      }),
    url: z
      .string()
      .optional()
      .meta({ ...on("channel", "shortenLink"), title: "URL", requiredWhenShown: true }),
    services: z
      .string()
      .optional()
      .meta({
        ...on("idea", "create"),
        description:
          "Services with commas between, for example instagram,linkedin. The idea is for these services",
      }),
    imageUrls: z
      .string()
      .optional()
      .meta({
        ...on(["post", "contentItem", "idea"], "create", "update", "createDraft", "updateDraft"),
        title: "Image URLs",
        ui: "textarea",
        description:
          "URLs with commas or new lines between. Buffer does not host files: the URLs must be public. Not used if Assets (JSON) is set",
      }),
    videoUrl: z
      .string()
      .optional()
      .meta({
        ...on(["post", "contentItem"], "create", "update", "createDraft", "updateDraft"),
        title: "Video URL",
        description: "A public URL of a video. Not used if Assets (JSON) is set",
      }),
    assets: z
      .string()
      .optional()
      .meta({
        ...on(["post", "contentItem"], "create", "update", "createDraft", "updateDraft"),
        title: "Assets (JSON)",
        ui: "code",
        placeholder: '[{"image":{"url":"https://example.com/a.jpg"}}]',
        description:
          "A JSON array of assets. Each entry has one of image, video, or document. On update, an empty array removes all assets",
      }),
    metadata: z
      .string()
      .optional()
      .meta({
        ...on("post", "create", "update"),
        title: "Metadata (JSON)",
        ui: "code",
        placeholder: '{"instagram":{"type":"post","shouldShareToFeed":true}}',
        description:
          "A JSON object for options of one network, for example instagram, facebook, youtube, pinterest, or a thread for twitter",
      }),
    posts: z
      .string()
      .optional()
      .meta({
        ...on("contentItem", "create", "promoteDraft"),
        title: "Posts (JSON)",
        ui: "code",
        placeholder:
          '[{"channelId":"…","text":"…","schedulingType":"automatic","mode":"addToQueue"}]',
        description:
          "A JSON array of posts, one for each channel. Each entry is a Buffer CreatePostInput",
        requiredWhenShown: true,
      }),
    aiAssisted: z
      .boolean()
      .default(false)
      .meta({
        ...on(["post", "contentItem", "idea"], "create", "update", "createDraft", "updateDraft"),
        title: "AI Assisted",
        description: "Turn on if AI helped to write the content",
      }),
    additionalInput: z
      .string()
      .optional()
      .meta({
        ui: "code",
        title: "Additional Input (JSON)",
        placeholder: '{"source":"zerodot"}',
        description:
          "A JSON object. Its fields go into the input of the Buffer call and replace fields that are set above. Use it for fields that this node has no field for",
        showWhen: {
          resource: [
            "post",
            "idea",
            "tag",
            "contentItem",
            "note",
            "snippet",
            "template",
            "pinterestBoard",
          ],
          operation: [
            "create",
            "update",
            "createDraft",
            "updateDraft",
            "promoteDraft",
            "getAll",
            "refresh",
          ],
        },
      }),

    // scheduling
    mode: z
      .enum(SHARE_MODES)
      .optional()
      .meta({
        ...on("post", "create", "update"),
        title: "Mode",
        labels: {
          addToQueue: "Add To Queue",
          shareNext: "Share Next",
          shareNow: "Share Now",
          customScheduled: "Custom Scheduled",
        },
        hints: {
          addToQueue: "The next free slot of the posting schedule",
          shareNext: "The next slot, before other posts in the queue",
          shareNow: "Send the post at once",
          customScheduled: "Send the post at the Due At time",
        },
        description: "Create: empty means Add To Queue. Update: empty means no change",
      }),
    schedulingType: z
      .enum(SCHEDULING_TYPES)
      .optional()
      .meta({
        ...on("post", "create", "update"),
        title: "Scheduling Type",
        labels: { automatic: "Automatic", notification: "Notification" },
        hints: {
          automatic: "Buffer publishes the post",
          notification: "Buffer sends a reminder to the mobile app, and a person publishes",
        },
        description: "Create: empty means Automatic",
      }),
    dueAt: z
      .string()
      .optional()
      .meta({
        ...on(["post", "idea", "channel"], "create", "update", "getDailyPostingLimits"),
        title: "Due At",
        placeholder: "2026-12-01T10:00:00.000Z",
        description: "A date and time in ISO 8601. Use with the Custom Scheduled mode",
      }),
    saveToDraft: z
      .boolean()
      .default(false)
      .meta({
        ...on("post", "create", "update"),
        title: "Save To Draft",
        description: "Save the post as a draft. Buffer does not publish it",
      }),
    needsApproval: z
      .boolean()
      .default(false)
      .meta({
        ...on("post", "create"),
        title: "Needs Approval",
        description: "Send the post for approval. Only for channels with an approval policy",
      }),
    approvalChange: z
      .enum(["request", "revert"])
      .optional()
      .meta({
        ...on("post", "update"),
        title: "Approval Change",
        labels: { request: "Request Approval", revert: "Withdraw Request" },
        description: "Empty keeps the approval state",
      }),
    position: z
      .enum(["top", "bottom"])
      .default("top")
      .meta({
        ...on("post", "moveInQueue"),
        labels: { top: "Top", bottom: "Bottom" },
      }),

    // filters
    statuses: z
      .string()
      .optional()
      .meta({
        ...on("post", "getAll"),
        title: "Statuses",
        description: `Statuses with commas between: ${POST_STATUSES.join(", ")}. Empty means all`,
      }),
    startDate: z
      .string()
      .optional()
      .meta({
        ...on("post", "getAll", "getAggregatedMetrics"),
        title: "Start Date",
        placeholder: "2026-01-01T00:00:00Z",
        description:
          "Posts created or due after this date. For metrics, the start of the range, not more than 2 years ago",
        requiredWhen: { operation: ["getAggregatedMetrics"] },
      }),
    endDate: z
      .string()
      .optional()
      .meta({
        ...on("post", "getAll", "getAggregatedMetrics"),
        title: "End Date",
        placeholder: "2026-01-31T00:00:00Z",
        description:
          "Posts created or due before this date. For metrics, the end of the range. The range is 365 days at most",
        requiredWhen: { operation: ["getAggregatedMetrics"] },
      }),
    sortField: z
      .enum(["dueAt", "createdAt"])
      .optional()
      .meta({
        ...on("post", "getAll"),
        title: "Sort By",
        labels: { dueAt: "Due At", createdAt: "Created At" },
      }),
    sortDirection: z
      .enum(["asc", "desc"])
      .default("desc")
      .meta({
        ...on(["post", "contentItem"], "getAll"),
        title: "Sort Order",
        labels: { asc: "Ascending", desc: "Descending" },
      }),
    lockedFilter: z
      .enum(["any", "locked", "unlocked"])
      .default("any")
      .meta({
        ...on(["channel", "tag"], "getAll"),
        title: "Locked",
        labels: { any: "All", locked: "Locked Only", unlocked: "Unlocked Only" },
      }),
    product: z
      .enum(["", "buffer", "publish", "analyze", "engage", "comments", "startPage"])
      .default("")
      .meta({
        ...on("channel", "getAll"),
        description: "Only channels that this Buffer product supports. Empty means all",
        labels: {
          "": "All",
          buffer: "Buffer",
          publish: "Publish",
          analyze: "Analyze",
          engage: "Engage",
          comments: "Comments",
          startPage: "Start Page",
        },
      }),
    contentStatus: z
      .enum(["", "draftContent", "postContent"])
      .default("")
      .meta({
        ...on("contentItem", "getAll"),
        title: "Content Status",
        labels: { "": "All", draftContent: "Draft", postContent: "Posts" },
      }),
    groupMembership: z
      .enum(["", "grouped", "ungrouped"])
      .default("")
      .meta({
        ...on("idea", "getAll"),
        title: "Group",
        labels: { "": "All", grouped: "In a Group", ungrouped: "Not in a Group" },
      }),
    groupId: z
      .string()
      .optional()
      .meta({
        ...on("idea", "create", "getAll"),
        title: "Group ID",
        description: "Create: the group for the idea. List: only ideas of this group",
      }),
    placeAfterId: z
      .string()
      .optional()
      .meta({
        ...on("idea", "create"),
        title: "Place After Idea ID",
        description: "Empty means the top of the group",
      }),
    targetDate: z
      .string()
      .optional()
      .meta({
        ...on("contentItem", "create", "createDraft", "update", "updateDraft"),
        title: "Target Date",
        placeholder: "2026-12-01T00:00:00Z",
        description: "A date for planning. It does not schedule posts",
      }),
    search: z
      .string()
      .optional()
      .meta({
        ...on("teamMember", "getAll"),
        description: "Text in the name or the email",
      }),
    audioId: z
      .string()
      .optional()
      .meta({ ...on("instagramAudio", "get"), title: "Audio ID", requiredWhenShown: true }),
    audioType: z
      .enum(["music", "originalSound"])
      .default("music")
      .meta({
        ...on("instagramAudio", "search", "getTrending"),
        title: "Audio Type",
        labels: { music: "Music", originalSound: "Original Sound" },
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on("instagramAudio", "search", "searchCatalog"),
        title: "Search Text",
        requiredWhenShown: true,
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        showWhen: {
          resource: [...new Set(LIST_OPERATIONS.map(([resource]) => resource))],
          operation: ["getAll"],
        },
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(50)
      .meta({
        showWhen: {
          resource: [...new Set(LIST_OPERATIONS.map(([resource]) => resource))],
          operation: ["getAll"],
          returnAll: [false],
        },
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

export type BufferConfig = z.output<typeof bufferConfig>;
