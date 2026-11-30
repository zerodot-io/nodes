// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["post", "media", "socialAccount", "postResult", "analytics"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  post: ["create", "getAll", "get", "update", "delete"],
  media: ["upload", "createUploadUrl", "getAll", "get", "delete"],
  socialAccount: ["getAll", "get", "disconnect", "createConnectLink", "searchInstagramAudio"],
  postResult: ["getAll", "get"],
  analytics: ["getAll", "get", "getDaily", "sync"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const PLATFORMS = [
  "bluesky",
  "facebook",
  "google_business",
  "instagram",
  "linkedin",
  "pinterest",
  "threads",
  "tiktok",
  "twitter",
  "youtube",
] as const;
export const POST_STATUSES = ["posted", "scheduled", "processing", "failed"] as const;
export const MEDIA_TYPES = ["image", "video"] as const;
export const UPLOAD_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "video/mp4",
  "video/quicktime",
  "application/pdf",
] as const;
export const CONNECT_PLATFORMS = [
  "instagram",
  "facebook",
  "tiktok",
  "youtube",
  "twitter",
  "linkedin",
  "threads",
  "pinterest",
  "bluesky",
] as const;

/** Show a field only for these operations of a resource. */
const on = (resource: Resource, ...operations: string[]) => ({
  showWhen: { resource: [resource], operation: operations },
});

const platformLabels = {
  bluesky: "Bluesky",
  facebook: "Facebook",
  google_business: "Google Business Profile",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  pinterest: "Pinterest",
  threads: "Threads",
  tiktok: "TikTok",
  twitter: "X (Twitter)",
  youtube: "YouTube",
};

export const postBridgeConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("post")
      .meta({
        labels: {
          post: "Post",
          media: "Media",
          socialAccount: "Social Account",
          postResult: "Post Result",
          analytics: "Analytics",
        },
        hints: {
          post: "Create, schedule, find, change, or delete posts",
          media: "Upload files and manage uploaded media",
          socialAccount: "List, connect, and disconnect social accounts",
          postResult: "See what happened to a post on each platform",
          analytics: "Views, likes, comments, and shares of published posts",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getAll")
      .meta({
        labels: {
          create: "Create",
          getAll: "Get Many",
          get: "Get",
          update: "Update",
          delete: "Delete",
          upload: "Upload",
          createUploadUrl: "Create Upload URL",
          disconnect: "Disconnect",
          createConnectLink: "Create Connect Link",
          searchInstagramAudio: "Search Instagram Audio",
          getDaily: "Get Daily",
          sync: "Sync",
        },
        hints: {
          create: "Publish a post now, schedule it, or save it as a draft",
          getAll: "Get all items, or use filters",
          get: "Get one item",
          update: "Change a scheduled or draft post",
          delete: "Delete a scheduled or draft post",
          upload: "Upload the binary data of the input and get a media ID",
          createUploadUrl: "Get a media ID and a signed upload URL. You send the file yourself",
          disconnect: "Disconnect a social account",
          createConnectLink: "Make a link that connects a social account for another person",
          searchInstagramAudio: "Find the music tracks that an Instagram account can use in a reel",
          getDaily: "Get the daily totals and changes of a post",
          sync: "Ask the platforms for new numbers. Once every 30 minutes",
        },
      }),

    // The item ID. A social account ID is a number. The other IDs are text.
    id: z
      .string()
      .optional()
      .meta({
        title: "ID",
        showWhen: {
          resource: ["post", "media", "socialAccount", "postResult", "analytics"],
          operation: ["get", "update", "delete", "disconnect", "searchInstagramAudio", "getDaily"],
        },
        description:
          "The ID of the item. For analytics, this is the ID of the post result. For a social account, this is a number",
        requiredWhenShown: true,
      }),

    // Create and update a post
    caption: z
      .string()
      .optional()
      .meta({
        ...on("post", "create", "update"),
        ui: "textarea",
        description:
          "The text of the post. A caption is needed, unless the post is a draft. Links are removed for X (Twitter)",
        requiredWhen: { operation: ["create"], isDraft: [false] },
      }),
    socialAccounts: z
      .string()
      .optional()
      .meta({
        ...on("post", "create", "update"),
        title: "Social Account IDs",
        description:
          "IDs with commas between, for example 12,34. Use Get Many on Social Account to find them",
        requiredWhen: { operation: ["create"] },
      }),
    media: z
      .string()
      .optional()
      .meta({
        ...on("post", "create", "update"),
        title: "Media IDs",
        description: "Media IDs with commas between. Use the Upload operation of Media to get them",
      }),
    mediaUrls: z
      .string()
      .optional()
      .meta({
        ...on("post", "create", "update"),
        title: "Media URLs",
        description:
          "Public URLs with commas between. Post Bridge ignores them if the post has media IDs",
      }),
    binaryPropertyNames: z
      .string()
      .optional()
      .meta({
        ...on("post", "create"),
        title: "Binary Properties",
        description:
          "Names of properties of `binary` in the input, with commas between. Each file is uploaded and added to the media of the post",
      }),
    scheduleMode: z
      .enum(["now", "at", "queue"])
      .default("now")
      .meta({
        ...on("post", "create"),
        title: "Publish",
        labels: { now: "Now", at: "At a Date and Time", queue: "In the Next Queue Slot" },
      }),
    updateScheduleMode: z
      .enum(["unchanged", "now", "at"])
      .default("unchanged")
      .meta({
        ...on("post", "update"),
        title: "Publish",
        labels: { unchanged: "Keep as is", now: "Now", at: "At a Date and Time" },
        description:
          "To change a scheduled post, choose At a Date and Time and set the time again. If you do not, Post Bridge publishes the post now",
      }),
    scheduledAt: z
      .string()
      .optional()
      .meta({
        showWhen: {
          resource: ["post"],
          operation: ["create"],
          scheduleMode: ["at"],
        },
        title: "Date and Time",
        placeholder: "2026-12-31T23:59:00Z",
        description: "A date and time in ISO 8601 format",
        requiredWhenShown: true,
      }),
    scheduledAtUpdate: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["post"], operation: ["update"], updateScheduleMode: ["at"] },
        title: "Date and Time",
        placeholder: "2026-12-31T23:59:00Z",
        description: "A date and time in ISO 8601 format",
      }),
    queueTimezone: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["post"], operation: ["create"], scheduleMode: ["queue"] },
        title: "Queue Time Zone",
        placeholder: "America/New_York",
        description:
          "Optional. Empty means the time zone that is saved in your Post Bridge account",
      }),
    isDraft: z
      .boolean()
      .default(false)
      .meta({
        ...on("post", "create"),
        title: "Save as Draft",
        description: "Post Bridge does not publish a draft until you update it",
      }),
    draftState: z
      .enum(["unchanged", "draft", "send"])
      .default("unchanged")
      .meta({
        ...on("post", "update"),
        title: "Draft",
        labels: { unchanged: "Keep as is", draft: "Save as Draft", send: "Send the Draft" },
      }),
    processingEnabled: z
      .boolean()
      .default(true)
      .meta({
        ...on("post", "create", "update"),
        title: "Process Videos",
        description: "On: Post Bridge processes video files so that they can be posted",
      }),
    platformConfigurations: z
      .string()
      .optional()
      .meta({
        ...on("post", "create", "update"),
        ui: "textarea",
        title: "Platform Configurations (JSON)",
        placeholder: '{"tiktok":{"privacy_status":"private"},"instagram":{"placement":"story"}}',
        description:
          "A JSON object with one key for each platform: bluesky, facebook, google_business, instagram, linkedin, pinterest, threads, tiktok, twitter, youtube. Each platform can change the caption and the media",
      }),
    accountConfigurations: z
      .string()
      .optional()
      .meta({
        ...on("post", "create", "update"),
        ui: "textarea",
        title: "Account Configurations (JSON)",
        placeholder: '{"account_configurations":[{"account_id":12,"caption":"Other text"}]}',
        description:
          'A JSON object with the key "account_configurations". It changes the caption or the media for single accounts',
      }),

    // Upload media
    binaryPropertyName: z
      .string()
      .default("data")
      .meta({
        ...on("media", "upload"),
        title: "Binary Property",
        description: "The property of `binary` in the input that holds the file",
      }),
    fileName: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["media"], operation: ["upload", "createUploadUrl"] },
        title: "File Name",
        description:
          "The name of the file, with the extension. For Upload, empty means the name in the binary data",
        requiredWhen: { operation: ["createUploadUrl"] },
      }),
    mimeType: z
      .enum(UPLOAD_MIME_TYPES)
      .optional()
      .meta({
        showWhen: { resource: ["media"], operation: ["upload", "createUploadUrl"] },
        title: "File Type",
        labels: {
          "image/png": "PNG image",
          "image/jpeg": "JPEG image",
          "video/mp4": "MP4 video",
          "video/quicktime": "QuickTime video",
          "application/pdf": "PDF document",
        },
        description: "For Upload, empty means the type in the binary data",
        requiredWhen: { operation: ["createUploadUrl"] },
      }),
    sizeBytes: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on("media", "createUploadUrl"),
        title: "Size (Bytes)",
        description: "The size of the file in bytes",
        requiredWhenShown: true,
      }),

    // Connect link
    connectPlatform: z
      .enum(CONNECT_PLATFORMS)
      .default("instagram")
      .meta({
        ...on("socialAccount", "createConnectLink"),
        title: "Platform",
        labels: platformLabels,
        description: "One link connects one platform. Google Business Profile is not available",
      }),
    returnUrl: z
      .string()
      .optional()
      .meta({
        ...on("socialAccount", "createConnectLink"),
        title: "Return URL",
        placeholder: "https://app.example.com/social/callback",
        description:
          "Where the person goes after the platform consent screen. Use HTTPS (HTTP for localhost)",
        requiredWhenShown: true,
      }),
    expiresIn: z
      .number()
      .int()
      .min(60)
      .max(604_800)
      .optional()
      .meta({
        ...on("socialAccount", "createConnectLink"),
        title: "Expires In (Seconds)",
        description: "Empty means 86400 (24 hours). The most is 604800 (7 days)",
      }),
    audioQuery: z
      .string()
      .optional()
      .meta({
        ...on("socialAccount", "searchInstagramAudio"),
        title: "Search Text",
        description: "Empty gives the tracks that are trending now",
      }),
    audioType: z
      .enum(["music", "original_sound"])
      .optional()
      .meta({
        ...on("socialAccount", "searchInstagramAudio"),
        title: "Audio Type",
        labels: { music: "Music", original_sound: "Original Sound" },
      }),

    // Filters of lists
    platforms: z
      .string()
      .optional()
      .meta({
        showWhen: {
          resource: ["post", "postResult", "socialAccount"],
          operation: ["getAll"],
        },
        title: "Platforms",
        placeholder: "instagram,tiktok",
        description: `Platform names with commas between. Post Bridge uses: ${PLATFORMS.join(", ")}`,
      }),
    analyticsPlatform: z
      .string()
      .optional()
      .meta({
        ...on("analytics", "getAll", "sync"),
        title: "Platform",
        placeholder: "tiktok",
        description:
          "Only one platform. Empty means all platforms. Sync works for tiktok, youtube, and instagram",
      }),
    statuses: z
      .string()
      .optional()
      .meta({
        ...on("post", "getAll"),
        title: "Statuses",
        placeholder: "scheduled,failed",
        description: `Statuses with commas between: ${POST_STATUSES.join(", ")}`,
      }),
    postIds: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["postResult", "media"], operation: ["getAll"] },
        title: "Post IDs",
        description: "Only items of these posts. IDs with commas between",
      }),
    mediaTypes: z
      .string()
      .optional()
      .meta({
        ...on("media", "getAll"),
        title: "Media Types",
        placeholder: "image,video",
        description: "Types with commas between: image, video",
      }),
    usernames: z
      .string()
      .optional()
      .meta({
        ...on("socialAccount", "getAll"),
        description: "Only these usernames. Names with commas between",
      }),
    externalRef: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["socialAccount"], operation: ["getAll", "createConnectLink"] },
        title: "External Reference",
        description:
          "Your own reference for a customer. Create Connect Link saves it on the accounts. Get Many finds the accounts with it",
      }),
    workspaceId: z
      .string()
      .optional()
      .meta({
        ...on("socialAccount", "getAll"),
        title: "Workspace ID",
        description: "Only accounts of this workspace",
      }),
    postResultIds: z
      .string()
      .optional()
      .meta({
        ...on("analytics", "getAll"),
        title: "Post Result IDs",
        description: "Only these post results. IDs with commas between",
      }),
    timeframe: z
      .string()
      .optional()
      .meta({
        ...on("analytics", "getAll"),
        placeholder: "all",
        description: "The time frame of the numbers. Empty means all",
      }),
    analyticsMediaType: z
      .enum(["video", "slideshow"])
      .optional()
      .meta({
        ...on("analytics", "getAll"),
        title: "Media Type",
        labels: { video: "Video", slideshow: "Slideshow" },
      }),

    // Lists
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        showWhen: {
          resource: ["post", "media", "socialAccount", "postResult", "analytics"],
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
          resource: ["post", "media", "socialAccount", "postResult", "analytics"],
          operation: ["getAll"],
          returnAll: [false],
        },
      }),
    timeoutMs: z
      .number()
      .int()
      .min(1)
      .max(600_000)
      .default(30_000)
      .meta({ title: "Timeout (ms)", description: "The time limit for each call" }),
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

export type PostBridgeConfig = z.output<typeof postBridgeConfig>;
