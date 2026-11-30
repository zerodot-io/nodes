// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the Hootsuite REST API.

export const RESOURCES = [
  "me",
  "message",
  "comment",
  "media",
  "socialProfile",
  "member",
  "organization",
  "team",
  "scimUser",
  "scimGroup",
  "scimResourceType",
] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  me: ["get", "getOrganizations", "getSocialProfiles", "getAdAccounts"],
  message: ["schedule", "get", "getAll", "delete", "approve", "reject", "getHistory"],
  comment: ["get", "approve", "reject"],
  media: ["createUploadUrl", "upload", "get"],
  socialProfile: ["get", "getAll", "getTeams"],
  member: ["get", "create", "getOrganizations"],
  organization: [
    "getMembers",
    "removeMember",
    "getMemberPermissions",
    "getMemberTeams",
    "getMemberSocialProfiles",
    "getMemberSocialProfilePermissions",
  ],
  team: [
    "get",
    "getAll",
    "create",
    "addMember",
    "getMembers",
    "getMemberPermissions",
    "getSocialProfiles",
  ],
  scimUser: ["create", "get", "getAll", "replace", "update"],
  scimGroup: ["create", "get", "getAll", "replace", "update"],
  scimResourceType: ["getAll"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field only for these operations of a resource. */
const on = (resource: Resource, ...operations: string[]) => ({
  showWhen: { resource: [resource], operation: operations },
});

/** The lists that follow pages. */
const LIST_SHOW = {
  resource: ["message", "scimUser", "scimGroup"],
  operation: ["getAll"],
};

export const REVIEWER_TYPES = ["MEMBER", "EXTERNAL"] as const;
export const LANGUAGES = [
  "en",
  "ja",
  "fr",
  "it",
  "es",
  "de",
  "pt_BR",
  "pl",
  "id",
  "zh_CN",
  "zh_HK",
  "zh_TW",
  "nl",
  "ko",
  "ar",
  "ru",
  "th",
  "tr",
] as const;
export const VIDEO_CATEGORIES = [
  "BEAUTY_FASHION",
  "BUSINESS",
  "CARS_TRUCKS",
  "COMEDY",
  "CUTE_ANIMALS",
  "ENTERTAINMENT",
  "FAMILY",
  "FOOD_HEALTH",
  "HOME",
  "LIFESTYLE",
  "MUSIC",
  "NEWS",
  "POLITICS",
  "SCIENCE",
  "SPORTS",
  "TECHNOLOGY",
  "VIDEO_GAMING",
  "OTHER",
] as const;

export const hootsuiteConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("message")
      .meta({
        labels: {
          me: "Me",
          message: "Message",
          comment: "Comment",
          media: "Media",
          socialProfile: "Social Profile",
          member: "Member",
          organization: "Organization",
          team: "Team",
          scimUser: "SCIM User",
          scimGroup: "SCIM Group",
          scimResourceType: "SCIM Resource Type",
        },
        hints: {
          me: "Get the member that is signed in, and the organizations and profiles of this member",
          message: "Schedule, get, list, delete, and review messages",
          comment: "Get, approve, or reject a comment that needs review",
          media: "Upload a file and get the status of an upload",
          socialProfile: "Get social profiles and the teams of a profile",
          member: "Get or create a member",
          organization: "Members of an organization and what they can do",
          team: "Get or create teams, and work with the members of a team",
          scimUser: "Manage users with SCIM 2.0",
          scimGroup: "Manage groups (teams) with SCIM 2.0",
          scimResourceType: "Get the SCIM resource types",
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
          replace: "Replace",
          update: "Update",
          delete: "Delete",
          schedule: "Schedule",
          approve: "Approve",
          reject: "Reject",
          getHistory: "Get Review History",
          getOrganizations: "Get Organizations",
          getSocialProfiles: "Get Social Profiles",
          getAdAccounts: "Get Ad Accounts",
          createUploadUrl: "Create Upload URL",
          upload: "Upload",
          getTeams: "Get Teams",
          getMembers: "Get Members",
          removeMember: "Remove Member",
          getMemberPermissions: "Get Member Permissions",
          getMemberTeams: "Get Member Teams",
          getMemberSocialProfiles: "Get Member Social Profiles",
          getMemberSocialProfilePermissions: "Get Member Social Profile Permissions",
          addMember: "Add Member",
        },
        hints: {
          get: "Get one item",
          getAll: "Get many items",
          create: "Create a new item",
          replace: "Replace an item with the new data",
          update: "Change some fields of an item",
          delete: "Delete an item",
          schedule: "Schedule a message on one or more social profiles",
          approve: "Approve an item that waits for review",
          reject: "Reject an item that waits for review",
          getHistory: "Get the review history of a message",
          getOrganizations: "Get organizations",
          getSocialProfiles: "Get social profiles",
          getAdAccounts: "Get ad accounts of the member in an organization",
          createUploadUrl: "Get a URL to upload a file to. You upload the file yourself",
          upload: "Upload binary data from the input, and wait until it is ready",
          getTeams: "Get teams",
          getMembers: "Get members",
          removeMember: "Remove a member from an organization",
          getMemberPermissions: "Get the permissions of a member",
          getMemberTeams: "Get the teams of a member in an organization",
          getMemberSocialProfiles: "Get the social profiles of a member in an organization",
          getMemberSocialProfilePermissions:
            "Get what a member can do with one social profile in an organization",
          addMember: "Add a member to a team",
        },
      }),

    // IDs
    organizationId: z
      .string()
      .optional()
      .meta({
        showWhen: {
          resource: ["organization", "team", "me"],
          operation: [
            "getMembers",
            "removeMember",
            "getMemberPermissions",
            "getMemberTeams",
            "getMemberSocialProfiles",
            "getMemberSocialProfilePermissions",
            "getAll",
            "create",
            "addMember",
            "getMemberPermissions",
            "getSocialProfiles",
            "getAdAccounts",
          ],
        },
        title: "Organization ID",
        description: "The ID of the organization",
        requiredWhen: [
          { resource: ["me"], operation: ["getAdAccounts"] },
          { resource: ["organization"] },
          {
            resource: ["team"],
            operation: [
              "getAll",
              "create",
              "addMember",
              "getMembers",
              "getMemberPermissions",
              "getSocialProfiles",
            ],
          },
        ],
      }),
    teamId: z
      .string()
      .optional()
      .meta({
        showWhen: {
          resource: ["team"],
          operation: [
            "get",
            "addMember",
            "getMembers",
            "getMemberPermissions",
            "getSocialProfiles",
          ],
        },
        title: "Team ID",
        requiredWhenShown: true,
      }),
    memberId: z
      .string()
      .optional()
      .meta({
        showWhen: {
          resource: ["member", "organization", "team", "scimUser"],
          operation: [
            "get",
            "getOrganizations",
            "removeMember",
            "getMemberPermissions",
            "getMemberTeams",
            "getMemberSocialProfiles",
            "getMemberSocialProfilePermissions",
            "addMember",
            "replace",
            "update",
          ],
        },
        title: "Member ID",
        requiredWhenShown: true,
      }),
    socialProfileId: z
      .string()
      .optional()
      .meta({
        showWhen: {
          resource: ["socialProfile", "organization"],
          operation: ["get", "getTeams", "getMemberSocialProfilePermissions"],
        },
        title: "Social Profile ID",
        requiredWhenShown: true,
      }),
    messageId: z
      .string()
      .optional()
      .meta({
        ...on("message", "get", "delete", "approve", "reject", "getHistory"),
        title: "Message ID",
        requiredWhenShown: true,
      }),
    commentId: z
      .string()
      .optional()
      .meta({
        ...on("comment", "get", "approve", "reject"),
        title: "Comment ID",
        requiredWhenShown: true,
      }),
    mediaId: z
      .string()
      .optional()
      .meta({ ...on("media", "get"), title: "Media ID", requiredWhenShown: true }),
    groupId: z
      .string()
      .optional()
      .meta({
        ...on("scimGroup", "get", "replace", "update"),
        title: "Group ID",
        requiredWhenShown: true,
      }),

    // message: schedule
    text: z
      .string()
      .optional()
      .meta({ ...on("message", "schedule"), ui: "textarea", description: "The text of the post" }),
    socialProfileIds: z
      .string()
      .optional()
      .meta({
        ...on("message", "schedule", "getAll"),
        title: "Social Profile IDs",
        description:
          "Social profile IDs with commas between. To schedule: needed. To list: empty means all",
        requiredWhen: { operation: ["schedule"] },
      }),
    scheduledSendTime: z
      .string()
      .optional()
      .meta({
        ...on("message", "schedule"),
        title: "Send Time",
        description:
          "Time to send, in ISO 8601 format with a UTC offset, for example 2030-01-01T10:00:00Z. Empty means send now. A video must be at least 15 minutes in the future",
      }),
    mediaIds: z
      .string()
      .optional()
      .meta({
        ...on("message", "schedule"),
        title: "Media IDs",
        description: "IDs of media that you uploaded, with commas between. The media must be ready",
      }),
    mediaUrls: z
      .string()
      .optional()
      .meta({
        ...on("message", "schedule"),
        title: "Media URLs",
        description:
          "Public URLs of images, with commas between. Hootsuite only allows ow.ly URLs here",
      }),
    binaryPropertyName: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["message", "media"], operation: ["schedule", "upload"] },
        title: "Binary Property",
        description:
          "Name of the binary property in the input to upload. For a message: empty means no upload. For media: empty means data",
      }),
    webhookUrls: z
      .string()
      .optional()
      .meta({
        ...on("message", "schedule"),
        title: "Webhook URLs",
        description:
          "URLs with commas between. Hootsuite calls them when the message state changes",
      }),
    tags: z
      .string()
      .optional()
      .meta({
        ...on("message", "schedule"),
        description: "Tags with commas between. The profiles must belong to your organization",
      }),
    emailNotification: z
      .boolean()
      .optional()
      .meta({
        ...on("message", "schedule"),
        description: "Send an email to the author when the message is sent",
      }),
    latitude: z.number().min(-90).max(90).optional().meta(on("message", "schedule")),
    longitude: z.number().min(-180).max(180).optional().meta(on("message", "schedule")),
    facebookVideoTitle: z
      .string()
      .optional()
      .meta({
        ...on("message", "schedule"),
        title: "Facebook Video Title",
        description: "Title for each video in Media IDs, for Facebook",
      }),
    facebookVideoCategory: z
      .enum(VIDEO_CATEGORIES)
      .optional()
      .meta({
        ...on("message", "schedule"),
        title: "Facebook Video Category",
        description: "Category for each video in Media IDs, for Facebook",
      }),
    targeting: z
      .string()
      .optional()
      .meta({
        ...on("message", "schedule"),
        ui: "code",
        description:
          'JSON object for targeting, for example {"facebookPage":{"ageMin":18}}. Keys: facebookPage, linkedInCompany, linkedInV2Company',
      }),
    privacy: z
      .string()
      .optional()
      .meta({
        ...on("message", "schedule"),
        ui: "code",
        description:
          'JSON object for privacy, for example {"facebook":{"visibility":["everyone"]}}. Keys: facebook, linkedIn',
      }),
    extendedInfo: z
      .string()
      .optional()
      .meta({
        ...on("message", "schedule"),
        ui: "code",
        description:
          'JSON array for extra network data. Pinterest needs it, for example [{"socialProfileType":"PINTEREST","socialProfileId":"1","data":{"boardId":"2","destinationUrl":"https://example.com"}}]',
      }),

    // message: list
    startTime: z
      .string()
      .optional()
      .meta({
        ...on("message", "getAll"),
        description: "Start of the time range, in ISO 8601 format",
        requiredWhenShown: true,
      }),
    endTime: z
      .string()
      .optional()
      .meta({
        ...on("message", "getAll"),
        description: "End of the time range, in ISO 8601 format. At most 4 weeks after the start",
        requiredWhenShown: true,
      }),
    state: z
      .enum(["", "PENDING_APPROVAL", "REJECTED", "SENT", "SCHEDULED", "SEND_FAILED_PERMANENTLY"])
      .optional()
      .meta({
        ...on("message", "getAll"),
        labels: {
          "": "Any",
          PENDING_APPROVAL: "Pending Approval",
          REJECTED: "Rejected",
          SENT: "Sent",
          SCHEDULED: "Scheduled",
          SEND_FAILED_PERMANENTLY: "Send Failed",
        },
        description: "Show only messages in this state",
      }),
    includeUnscheduledReviewMsgs: z
      .boolean()
      .optional()
      .meta({
        ...on("message", "getAll"),
        title: "Include Send-Now Review Messages",
        description: "Also return messages for review that Hootsuite sends now",
      }),

    // review
    sequenceNumber: z
      .number()
      .int()
      .optional()
      .meta({
        ...on("message", "approve", "reject"),
        showWhen: {
          resource: ["message", "comment"],
          operation: ["approve", "reject"],
        },
        title: "Sequence Number",
        description: "The sequence number of the review step. Get it from the review history",
        requiredWhenShown: true,
      }),
    reviewerType: z
      .enum(REVIEWER_TYPES)
      .optional()
      .meta({
        showWhen: { resource: ["message", "comment"], operation: ["approve", "reject"] },
        labels: { MEMBER: "Member", EXTERNAL: "External" },
        description: "Type of reviewer. Empty means Hootsuite uses its default",
      }),
    reason: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["message", "comment"], operation: ["reject"] },
        description: "The reason for the rejection",
        requiredWhenShown: true,
      }),

    // media
    mimeType: z
      .string()
      .optional()
      .meta({
        ...on("media", "createUploadUrl", "upload"),
        title: "MIME Type",
        description:
          "For Create Upload URL: needed, for example video/mp4. For Upload: empty means the type of the binary data",
        requiredWhen: { operation: ["createUploadUrl"] },
      }),
    sizeBytes: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on("media", "createUploadUrl"),
        title: "Size in Bytes",
        description: "The size of the file. It must match the file that you upload",
        requiredWhenShown: true,
      }),
    waitUntilReady: z
      .boolean()
      .default(true)
      .meta({
        ...on("media", "upload"),
        description: "Check the status until Hootsuite has processed the file",
      }),
    pollIntervalMs: z
      .number()
      .int()
      .min(0)
      .max(60_000)
      .default(2000)
      .meta({
        showWhen: { resource: ["media", "message"], operation: ["upload", "schedule"] },
        title: "Poll Interval (ms)",
        description: "Time between two status checks of an upload",
      }),
    readyTimeoutSeconds: z
      .number()
      .int()
      .min(1)
      .max(3600)
      .default(120)
      .meta({
        showWhen: { resource: ["media", "message"], operation: ["upload", "schedule"] },
        title: "Ready Timeout (s)",
        description: "Most time to wait until an upload is ready",
      }),

    // member
    organizationIds: z
      .string()
      .optional()
      .meta({
        ...on("member", "create"),
        title: "Organization IDs",
        description: "Organization IDs with commas between",
        requiredWhenShown: true,
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...on("member", "create"),
        placeholder: "name@example.com",
        requiredWhenShown: true,
      }),
    fullName: z
      .string()
      .optional()
      .meta({ ...on("member", "create"), title: "Full Name", requiredWhenShown: true }),
    companyName: z
      .string()
      .optional()
      .meta({ ...on("member", "create"), title: "Company Name" }),
    bio: z.string().optional().meta(on("member", "create")),
    timezone: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["member", "scimUser"], operation: ["create", "replace"] },
        description: "Timezone name, for example America/Vancouver",
      }),
    language: z
      .enum(LANGUAGES)
      .optional()
      .meta({
        showWhen: { resource: ["member", "scimUser"], operation: ["create", "replace"] },
        description: "Language of the member. For SCIM it is the preferred language",
      }),

    // team
    teamName: z
      .string()
      .optional()
      .meta({
        ...on("team", "create"),
        title: "Team Name",
        description: "2 to 200 characters",
        requiredWhenShown: true,
      }),

    // SCIM
    userName: z
      .string()
      .optional()
      .meta({
        ...on("scimUser", "create", "replace"),
        title: "User Name",
        description: "The unique user name. Usually the email address",
        requiredWhenShown: true,
      }),
    displayName: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["scimUser", "scimGroup"], operation: ["create", "replace"] },
        title: "Display Name",
        requiredWhenShown: true,
      }),
    givenName: z
      .string()
      .optional()
      .meta({ ...on("scimUser", "create", "replace"), title: "Given Name" }),
    familyName: z
      .string()
      .optional()
      .meta({ ...on("scimUser", "create", "replace"), title: "Family Name" }),
    scimEmail: z
      .string()
      .optional()
      .meta({ ...on("scimUser", "create", "replace"), title: "Email" }),
    scimTitle: z
      .string()
      .optional()
      .meta({ ...on("scimUser", "create", "replace"), title: "Job Title" }),
    active: z
      .boolean()
      .default(true)
      .meta({
        ...on("scimUser", "create", "replace"),
        description: "If off, the user is inactive",
      }),
    groupIds: z
      .string()
      .optional()
      .meta({
        ...on("scimUser", "create", "replace"),
        title: "Group IDs",
        description: "Group IDs with commas between",
      }),
    memberIds: z
      .string()
      .optional()
      .meta({
        ...on("scimGroup", "create", "replace"),
        title: "Member IDs",
        description: "Member IDs with commas between",
      }),
    patchOperations: z
      .string()
      .optional()
      .meta({
        ...on("scimUser", "update"),
        showWhen: { resource: ["scimUser", "scimGroup"], operation: ["update"] },
        ui: "code",
        title: "Operations",
        description:
          'JSON array of SCIM patch operations, for example [{"op":"replace","path":"active","value":false}]',
        requiredWhenShown: true,
      }),
    scimFilter: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["scimUser", "scimGroup"], operation: ["getAll"] },
        title: "Filter",
        description: 'SCIM filter, for example userName eq "name@example.com"',
      }),

    // lists
    returnAll: z.boolean().default(false).meta({ showWhen: LIST_SHOW }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(50)
      .meta({ showWhen: { ...LIST_SHOW, returnAll: [false] } }),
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

export type HootsuiteConfig = z.output<typeof hootsuiteConfig>;
