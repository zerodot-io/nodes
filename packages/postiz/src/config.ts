// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// The API of Postiz calls a channel an "integration". The node says "channel", as the Postiz app does.

export const RESOURCES = [
  "post",
  "channel",
  "group",
  "analytics",
  "notification",
  "media",
  "video",
  "clipping",
] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  post: [
    "create",
    "getAll",
    "delete",
    "deleteByGroup",
    "getMissingContent",
    "updateReleaseId",
    "changeStatus",
    "updateSettings",
    "updateAttachments",
  ],
  channel: [
    "getAll",
    "delete",
    "getOAuthUrl",
    "createConnectLink",
    "getSettings",
    "triggerTool",
    "checkConnection",
    "getAccount",
    "findSlot",
  ],
  group: ["getAll"],
  analytics: ["getPlatform", "getPost"],
  notification: ["getAll"],
  media: ["uploadFile", "uploadFromUrl", "getStatus", "getAll"],
  video: ["generate", "runFunction"],
  clipping: ["create", "get", "getAll"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const POST_TYPES = ["draft", "schedule", "now"] as const;
export const STATUSES = ["draft", "schedule"] as const;
export const VALUE_TYPES = ["string", "number", "boolean", "json"] as const;
export const VIDEO_OUTPUTS = ["vertical", "horizontal"] as const;
export const CLIP_FITS = ["blur", "crop"] as const;

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

// The shapes of the lists follow the "fixed collection" shape: a list inside an object.
const imageItem = z.object({
  id: z.string().meta({ description: "ID of the file. Get it from Upload" }),
  path: z.string().meta({ description: "URL of the file. Get it from Upload" }),
  alt: z.string().optional().meta({ description: "Text for screen readers" }),
  thumbnailTimestamp: z
    .number()
    .optional()
    .meta({ description: "Video only. The millisecond of the frame for the cover" }),
});
export const imageList = z.object({ imageItem: z.array(imageItem).default([]) });

const contentItem = z.object({
  content: z.string().meta({ description: "The text of the post" }),
  id: z.string().optional().meta({ description: "ID of an existing post, to update it" }),
  image: imageList.optional(),
});

const setting = z.object({
  key: z.string().meta({ description: 'The name of the setting, such as "__type"' }),
  valueType: z.enum(VALUE_TYPES).default("string"),
  stringValue: z.string().optional(),
  numberValue: z.number().optional(),
  booleanValue: z.boolean().optional(),
  jsonValue: z.string().optional().meta({ description: "A JSON object or array" }),
});

const postItem = z.object({
  integrationId: z.string().meta({
    title: "Channel ID",
    description: "Get the ID with Channel > Get Many, or from the Postiz app",
  }),
  group: z.string().optional().meta({ description: "A group ID for related posts" }),
  settings: z.object({ setting: z.array(setting).default([]) }).optional(),
  value: z.object({ contentItem: z.array(contentItem).default([]) }).optional(),
});

const tagItem = z.object({ value: z.string(), label: z.string() });

const keyValue = z.object({ key: z.string(), value: z.string() });
const keyValueList = z.object({ parameter: z.array(keyValue).default([]) });

export const postizConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("post")
      .meta({
        labels: {
          post: "Post",
          channel: "Channel",
          group: "Group",
          analytics: "Analytics",
          notification: "Notification",
          media: "Media",
          video: "Video",
          clipping: "Clipping",
        },
        hints: {
          post: "Create, find, change, and delete posts",
          channel: "Connected social media accounts, their settings, and tools",
          group: "Customer groups of channels",
          analytics: "Numbers of a channel or of a published post",
          notification: "Notifications of the organization",
          media: "Upload files and list the media library",
          video: "Make a video with AI",
          clipping: "Cut short clips from a YouTube video",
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
          delete: "Delete",
          deleteByGroup: "Delete by Group",
          getMissingContent: "Get Missing Content",
          updateReleaseId: "Update Release ID",
          changeStatus: "Change Status",
          updateSettings: "Update Settings",
          updateAttachments: "Update Attachments",
          getOAuthUrl: "Get OAuth URL",
          createConnectLink: "Create Connect Link",
          getSettings: "Get Settings and Tools",
          triggerTool: "Trigger a Tool",
          checkConnection: "Check Connection",
          getAccount: "Get Connected Account",
          findSlot: "Find Free Slot",
          getPlatform: "Get Channel Analytics",
          getPost: "Get Post Analytics",
          uploadFile: "Upload File",
          uploadFromUrl: "Upload From URL",
          getStatus: "Get Status",
          generate: "Generate Video",
          runFunction: "Run Video Function",
        },
        hints: {
          create: "Create, schedule, or publish a post. For clipping: start a new clipping",
          getAll: "Get all items, or use filters",
          get: "Get one item",
          delete: "Delete one item",
          deleteByGroup: "Delete all posts of a group",
          getMissingContent:
            "Get recent content from the platform for a post with a missing release ID",
          updateReleaseId: "Link a post with a missing release ID to its published content",
          changeStatus: "Move a post between draft and schedule",
          updateSettings: "Merge new keys into the settings of a post that is not published",
          updateAttachments: "Replace the media of a post that is not published",
          getOAuthUrl: "Get the OAuth URL to connect a new channel",
          createConnectLink: "Make a link that lets a person connect a channel. It works 1 hour",
          getSettings: "Get the rules, the settings schema, and the tools of a channel",
          triggerTool: "Run a tool of a channel, such as a list of Reddit flairs",
          checkConnection: "Check that the API key is valid",
          getAccount: "Get the workspace that the API key acts for",
          findSlot: "Get the next free time slot of a channel",
          getPlatform: "Followers, impressions, and other numbers of a channel",
          getPost: "Likes, comments, and other numbers of a published post",
          uploadFile: "Upload a file of the input",
          uploadFromUrl: "Upload a file from a URL",
          getStatus: "Check if an upload with Adjust is ready",
          generate: "Make a video with AI",
          runFunction: "Run a function of a video type, such as loading the voices",
        },
      }),

    // ids
    postId: z
      .string()
      .optional()
      .meta({
        title: "Post ID",
        ...on({
          post: [
            "delete",
            "getMissingContent",
            "updateReleaseId",
            "changeStatus",
            "updateSettings",
            "updateAttachments",
          ],
          analytics: ["getPost"],
        }),
        description: "Delete: all posts of the same group go away too",
        requiredWhenShown: true,
      }),
    group: z
      .string()
      .optional()
      .meta({
        title: "Group",
        ...on({ post: ["deleteByGroup"] }),
        description: "The group ID of the posts",
        requiredWhenShown: true,
      }),
    integrationId: z
      .string()
      .optional()
      .meta({
        title: "Channel ID",
        ...on({
          channel: ["delete", "getSettings", "triggerTool", "findSlot"],
          analytics: ["getPlatform"],
        }),
        description: "Get the ID with Channel > Get Many, or from the Postiz app",
        requiredWhenShown: true,
      }),
    mediaId: z
      .string()
      .optional()
      .meta({
        title: "Media ID",
        ...on({ media: ["getStatus"] }),
        description: "The ID that the upload gave",
        requiredWhenShown: true,
      }),
    clippingId: z
      .string()
      .optional()
      .meta({ title: "Clipping ID", ...on({ clipping: ["get"] }), requiredWhenShown: true }),

    // create post
    type: z
      .enum(POST_TYPES)
      .default("now")
      .meta({
        title: "Type",
        ...on({ post: ["create"] }),
        labels: { draft: "Draft", schedule: "Schedule", now: "Now" },
        hints: {
          draft: "Save the post. Do not publish it",
          schedule: "Publish the post at the date",
          now: "Publish the post now",
        },
      }),
    shortLink: z
      .boolean()
      .default(false)
      .meta({
        title: "Short Link",
        ...on({ post: ["create"] }),
        description: "Whether to use short links",
      }),
    date: z
      .string()
      .optional()
      .meta({
        title: "Date",
        ...on({ post: ["create"] }),
        description: "Date and time of the post, in UTC ISO format. Empty means now",
      }),
    order: z
      .string()
      .optional()
      .meta({ title: "Order", ...on({ post: ["create"] }), description: "Order of the posts" }),
    interval: z
      .number()
      .optional()
      .meta({
        title: "Interval",
        ...on({ post: ["create"] }),
        description: "Interval between the posts",
      }),
    tags: z
      .object({ tag: z.array(tagItem).default([]) })
      .optional()
      .meta({ title: "Tags", ...on({ post: ["create"] }), description: "Tags for the post" }),
    posts: z
      .object({ post: z.array(postItem).default([]) })
      .optional()
      .meta({
        title: "Posts",
        ...on({ post: ["create"] }),
        description: "One entry for each channel. A draft needs no entry",
      }),

    // list posts
    startDate: z
      .string()
      .optional()
      .meta({
        title: "Start Date (UTC)",
        ...on({ post: ["getAll"] }),
        description: "Start of the range, in UTC ISO format",
        requiredWhenShown: true,
      }),
    endDate: z
      .string()
      .optional()
      .meta({
        title: "End Date (UTC)",
        ...on({ post: ["getAll"] }),
        description: "End of the range, in UTC ISO format",
        requiredWhenShown: true,
      }),
    customer: z
      .string()
      .optional()
      .meta({
        title: "Customer",
        ...on({ post: ["getAll"], channel: ["getAll"] }),
        description: "Only items of this customer (group) ID. Optional",
      }),

    // post changes
    releaseId: z
      .string()
      .optional()
      .meta({
        title: "Release ID",
        ...on({ post: ["updateReleaseId"] }),
        description: "The ID of the content on the platform. Get it from Get Missing Content",
        requiredWhenShown: true,
      }),
    status: z
      .enum(STATUSES)
      .default("schedule")
      .meta({
        title: "Status",
        ...on({ post: ["changeStatus"] }),
        labels: { draft: "Draft", schedule: "Schedule" },
        hints: {
          draft: "Stop the publishing of the post",
          schedule: "Publish the post at its date",
        },
      }),
    postSettings: z
      .string()
      .optional()
      .meta({
        title: "Settings (JSON)",
        ui: "code",
        ...on({ post: ["updateSettings"] }),
        placeholder: '{"who_can_reply_post":"everyone"}',
        description: "A JSON object. Only these keys change",
        requiredWhenShown: true,
      }),
    attachments: imageList.optional().meta({
      title: "Attachments",
      ...on({ post: ["updateAttachments"] }),
      description: "The full new list. An empty list removes all media",
    }),

    // channel
    integration: z
      .string()
      .optional()
      .meta({
        title: "Platform",
        ...on({ channel: ["getOAuthUrl", "createConnectLink"] }),
        placeholder: "x",
        description: "The platform name, such as x, linkedin, facebook, instagram, or youtube",
        requiredWhenShown: true,
      }),
    refresh: z
      .string()
      .optional()
      .meta({
        title: "Refresh Channel ID",
        ...on({ channel: ["getOAuthUrl"] }),
        description: "A channel ID. Postiz then refreshes the token of this channel",
      }),
    redirectUrl: z
      .string()
      .optional()
      .meta({
        title: "Redirect URL",
        ...on({ channel: ["createConnectLink"] }),
        description: "Where the person goes after the connect. Empty means they stay on Postiz",
      }),
    methodName: z
      .string()
      .optional()
      .meta({
        title: "Method Name",
        ...on({ channel: ["triggerTool"] }),
        description: "The name of the tool. Get it with Get Settings and Tools",
        requiredWhenShown: true,
      }),
    triggerData: z
      .string()
      .optional()
      .meta({
        title: "Data (JSON)",
        ui: "code",
        ...on({ channel: ["triggerTool"] }),
        placeholder: '{"query":"summer"}',
        description: "A JSON object with the inputs of the tool",
      }),

    // analytics, notification, lists
    lookbackDays: z
      .number()
      .int()
      .min(1)
      .default(7)
      .meta({
        title: "Days",
        ...on({ analytics: ["getPlatform", "getPost"] }),
        description: "How many days to look back, such as 7, 30, or 90",
      }),
    page: z
      .number()
      .int()
      .min(1)
      .default(1)
      .meta({
        title: "Page",
        ...on({ notification: ["getAll"], media: ["getAll"], clipping: ["getAll"] }),
        description:
          "The page number, from 1. A page has 100 notifications, 18 media files, or 20 clippings",
      }),
    search: z
      .string()
      .optional()
      .meta({
        title: "Search",
        ...on({ media: ["getAll"] }),
        description: "Only files with this text in the original name",
      }),

    // upload
    binaryProperty: z
      .string()
      .default("data")
      .meta({
        title: "Binary Property",
        ...on({ media: ["uploadFile"] }),
        description: "The name of the binary property with the file data",
      }),
    url: z
      .string()
      .optional()
      .meta({
        title: "URL",
        ...on({ media: ["uploadFromUrl"], clipping: ["create"] }),
        description: "Upload: the URL of the file. Clipping: the URL of a YouTube video",
        requiredWhenShown: true,
      }),
    adjust: z
      .boolean()
      .default(false)
      .meta({
        title: "Adjust",
        ...on({ media: ["uploadFile", "uploadFromUrl"] }),
        description:
          "Scale the file to the limits of the platforms. This runs in the background. Use Get Status to see when it is done",
      }),

    // video
    videoType: z
      .string()
      .default("image-text-slides")
      .meta({
        title: "Video Type",
        ...on({ video: ["generate"] }),
        description: "The type of video: image-text-slides or veo3",
      }),
    output: z
      .enum(VIDEO_OUTPUTS)
      .default("vertical")
      .meta({
        title: "Output Format",
        ...on({ video: ["generate"] }),
        labels: { vertical: "Vertical", horizontal: "Horizontal" },
      }),
    customParameters: keyValueList.optional().meta({
      title: "Custom Parameters",
      ...on({ video: ["generate"] }),
      description:
        'Parameters of the video, such as prompt, voice, or images. A value can be JSON, such as [{"id":"...","path":"..."}]',
    }),
    functionName: z
      .string()
      .optional()
      .meta({
        title: "Function Name",
        ...on({ video: ["runFunction"] }),
        placeholder: "loadVoices",
        description: "The function to run, such as loadVoices",
        requiredWhenShown: true,
      }),
    identifier: z
      .string()
      .optional()
      .meta({
        title: "Identifier",
        ...on({ video: ["runFunction"] }),
        placeholder: "image-text-slides",
        description: "The video type of the function",
        requiredWhenShown: true,
      }),
    additionalParameters: keyValueList.optional().meta({
      title: "Additional Parameters",
      ...on({ video: ["runFunction"] }),
      description: "Parameters for the function",
    }),

    // clipping
    clipIntegrations: z
      .string()
      .optional()
      .meta({
        title: "Channel IDs",
        ...on({ clipping: ["create"] }),
        description:
          "Channel IDs with commas between (at most 20). Postiz makes a draft for each clip on each channel. Empty means the clips go only to the media library",
      }),
    clipCount: z
      .number()
      .int()
      .min(1)
      .max(10)
      .default(5)
      .meta({
        title: "Clips",
        ...on({ clipping: ["create"] }),
        description: "The most clips to make",
      }),
    clipFit: z
      .enum(CLIP_FITS)
      .default("blur")
      .meta({
        title: "Fit",
        ...on({ clipping: ["create"] }),
        labels: { blur: "Blur", crop: "Crop" },
        hints: {
          blur: "Keep the whole picture over a blurred copy of itself",
          crop: "Fill the clip with the middle of the picture",
        },
      }),

    timeoutMs: z.number().int().min(1_000).max(600_000).default(30_000).meta({
      title: "Timeout (ms)",
    }),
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

export type PostizConfig = z.output<typeof postizConfig>;
