// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the Contentful Content Delivery API (CDA), the Content
// Preview API (CPA), and the Content Management API (CMA).

export const SOURCES = ["delivery", "preview", "management"] as const;
export type Source = (typeof SOURCES)[number];

export const RESOURCES = [
  "entry",
  "asset",
  "upload",
  "contentType",
  "environment",
  "locale",
  "tag",
  "webhook",
  "space",
  "sync",
] as const;
export type Resource = (typeof RESOURCES)[number];

type OperationsMap = Partial<Record<Resource, readonly string[]>>;

/** The Delivery API and the Preview API are read-only and have the same endpoints. */
const READ_OPERATIONS = {
  entry: ["get", "getAll"],
  asset: ["get", "getAll"],
  contentType: ["get", "getAll"],
  locale: ["getAll"],
  space: ["get"],
  tag: ["get", "getAll"],
  sync: ["initial", "next"],
} as const satisfies OperationsMap;

const MANAGEMENT_OPERATIONS = {
  entry: [
    "create",
    "get",
    "getAll",
    "update",
    "delete",
    "publish",
    "unpublish",
    "archive",
    "unarchive",
  ],
  asset: [
    "create",
    "get",
    "getAll",
    "update",
    "delete",
    "process",
    "publish",
    "unpublish",
    "archive",
    "unarchive",
  ],
  upload: ["create"],
  contentType: ["create", "get", "getAll", "update", "delete", "activate", "deactivate"],
  environment: ["create", "get", "getAll", "delete"],
  locale: ["create", "get", "getAll", "update", "delete"],
  tag: ["create", "get", "getAll", "update", "delete"],
  webhook: ["create", "get", "getAll", "update", "delete"],
  space: ["get", "getAll"],
} as const satisfies OperationsMap;

export const OPERATIONS_OF: Record<Source, OperationsMap> = {
  delivery: READ_OPERATIONS,
  preview: READ_OPERATIONS,
  management: MANAGEMENT_OPERATIONS,
};

export const ALL_OPERATIONS = [
  "create",
  "get",
  "getAll",
  "update",
  "delete",
  "publish",
  "unpublish",
  "archive",
  "unarchive",
  "process",
  "activate",
  "deactivate",
  "initial",
  "next",
] as const;

export const SYNC_TYPES = [
  "all",
  "Entry",
  "Asset",
  "Deletion",
  "DeletedEntry",
  "DeletedAsset",
] as const;

const READ: readonly Source[] = ["delivery", "preview"];
const CMA: readonly Source[] = ["management"];

/** Show a field for these operations of these resources, in these sources. */
const on = (sources: readonly Source[], operations: OperationsMap) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    source: [...sources],
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

/** Rules of several `on` calls in one list. */
const onAny = (...parts: ReturnType<typeof on>[]) => ({
  showWhen: parts.flatMap((part) => part.showWhen),
});

const isList = onAny(
  on(READ, {
    entry: ["getAll"],
    asset: ["getAll"],
    contentType: ["getAll"],
    locale: ["getAll"],
    tag: ["getAll"],
  }),
  on(CMA, {
    entry: ["getAll"],
    asset: ["getAll"],
    contentType: ["getAll"],
    environment: ["getAll"],
    locale: ["getAll"],
    tag: ["getAll"],
    webhook: ["getAll"],
    space: ["getAll"],
  }),
);

/** The operations that change a version of an entity. They send X-Contentful-Version. */
const versioned = on(CMA, {
  entry: ["update", "publish", "unpublish", "archive", "unarchive"],
  asset: ["update", "process", "publish", "unpublish", "archive", "unarchive"],
  contentType: ["update", "activate", "deactivate"],
  locale: ["update"],
  tag: ["update", "delete"],
  webhook: ["update"],
});

const searchParamsMeta = {
  ui: "fields",
  title: "Search Parameters",
  description:
    "Name and value pairs for the query, such as fields.slug[match] or sys.createdAt[gte]. See the search parameters of the API",
} as const;

const selectMeta = {
  description: "Field paths with commas between, such as sys.id,fields.title. All fields if empty",
} as const;

const orderMeta = {
  description:
    "Field paths with commas between. A minus sign before a path reverses the order, such as -sys.createdAt",
} as const;

const queryMeta = {
  title: "Full Text Search",
  description: "Find items that have this text in a field",
} as const;

export const contentfulConfig = z
  .object({
    source: z
      .enum(SOURCES)
      .default("delivery")
      .meta({
        title: "API",
        labels: {
          delivery: "Delivery",
          preview: "Preview",
          management: "Management",
        },
        hints: {
          delivery: "Read published content with the Content Delivery API",
          preview: "Read draft and published content with the Content Preview API",
          management: "Read and change content and settings with the Content Management API",
        },
      }),
    resource: z
      .enum(RESOURCES)
      .default("entry")
      .meta({
        labels: {
          entry: "Entry",
          asset: "Asset",
          upload: "Upload",
          contentType: "Content Type",
          environment: "Environment",
          locale: "Locale",
          tag: "Tag",
          webhook: "Webhook",
          space: "Space",
          sync: "Sync",
        },
        hints: {
          entry: "An item of content",
          asset: "A file, such as an image or a document",
          upload: "Upload a file that an asset can use. Management API only",
          contentType: "The model of an entry",
          environment: "A copy of the content of a space. Management API only",
          locale: "A language of the content",
          tag: "A label for entries and assets",
          webhook: "A webhook definition of the space. Management API only",
          space: "A space with its content",
          sync: "Get the changes of content since the last sync. Delivery and Preview API only",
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
          publish: "Publish",
          unpublish: "Unpublish",
          archive: "Archive",
          unarchive: "Unarchive",
          process: "Process",
          activate: "Activate",
          deactivate: "Deactivate",
          initial: "Initial Sync",
          next: "Next Sync",
        },
        hints: {
          create: "Create a new item",
          get: "Get one item by its ID",
          getAll: "Get many items",
          update: "Change an item. The fields that you do not send are removed",
          delete: "Delete an item. This cannot be undone",
          publish: "Make the item available in the Delivery API",
          unpublish: "Remove the item from the Delivery API. It becomes a draft",
          archive: "Archive an item. It must not be published",
          unarchive: "Make an archived item a draft again",
          process: "Start the processing of the file of an asset",
          activate: "Publish the content type so entries can use it",
          deactivate: "Unpublish the content type. It must have no published entries",
          initial: "Get all content, and a token for the next sync",
          next: "Get the changes since the token that an earlier sync gave",
        },
      }),
    spaceId: z.string().optional().meta({
      title: "Space ID",
      description:
        "The ID of the space. If empty, the node uses the space ID of the credential. Management API needs it for most resources",
    }),
    environmentId: z
      .string()
      .default("master")
      .meta({
        ...onAny(
          on([...READ, ...CMA], {
            entry: ["create", "get", "getAll", "update", "delete", "publish", "unpublish"],
            asset: ["create", "get", "getAll", "update", "delete", "process", "publish"],
            upload: ["create"],
            contentType: ["create", "get", "getAll", "update", "delete", "activate", "deactivate"],
            locale: ["create", "get", "getAll", "update", "delete"],
            tag: ["create", "get", "getAll", "update", "delete"],
            sync: ["initial", "next"],
          }),
          on(CMA, {
            entry: ["archive", "unarchive"],
            asset: ["unpublish", "archive", "unarchive"],
            environment: ["create", "get", "delete"],
          }),
        ),
        title: "Environment ID",
        placeholder: "master",
        description:
          "The ID of the environment, or of an alias. For Environment, Create it is the ID of the new environment",
      }),

    // entry
    entryId: z
      .string()
      .optional()
      .meta({
        ...onAny(
          on(READ, { entry: ["get"] }),
          on(CMA, {
            entry: [
              "create",
              "get",
              "update",
              "delete",
              "publish",
              "unpublish",
              "archive",
              "unarchive",
            ],
          }),
        ),
        title: "Entry ID",
        description: "The ID of the entry. For Create it is optional: Contentful makes an ID",
        requiredWhen: {
          operation: ["get", "update", "delete", "publish", "unpublish", "archive", "unarchive"],
        },
      }),
    contentTypeId: z
      .string()
      .optional()
      .meta({
        ...onAny(
          on(READ, { contentType: ["get"] }),
          on(CMA, {
            entry: ["create"],
            contentType: ["create", "get", "update", "delete", "activate", "deactivate"],
          }),
        ),
        title: "Content Type ID",
        description:
          "The ID of the content type. For Content Type, Create it is optional: Contentful makes an ID",
        requiredWhen: [
          { resource: ["entry"] },
          {
            resource: ["contentType"],
            operation: ["get", "update", "delete", "activate", "deactivate"],
          },
        ],
      }),
    fieldsJson: z
      .string()
      .optional()
      .meta({
        ...on(CMA, { entry: ["create", "update"] }),
        ui: "code",
        title: "Fields",
        placeholder: '{"title": {"en-US": "Hello"}}',
        description:
          "A JSON object. Each key is a field ID. Each value is an object with a locale code as key, such as en-US",
        requiredWhen: { operation: ["update"] },
      }),
    tagIds: z
      .string()
      .optional()
      .meta({
        ...on(CMA, { entry: ["create", "update"], asset: ["create", "update"] }),
        title: "Tag IDs",
        description: "IDs of tags with commas between",
      }),
    include: z
      .number()
      .int()
      .min(0)
      .max(10)
      .optional()
      .meta({
        ...on(READ, { entry: ["get"] }),
        description: "How many levels of linked entries and assets the answer has. 0 to 10",
      }),
    entryFilters: z
      .object({
        contentType: z.string().meta({
          title: "Content Type ID",
          description: "Only entries of this content type. Needed for field search parameters",
        }),
        select: z.string().meta(selectMeta),
        include: z.number().int().min(0).max(10).meta({
          description: "How many levels of linked entries and assets the answer has. 0 to 10",
        }),
        locale: z.string().meta({
          placeholder: "en-US",
          description: "A locale code. Use * for all locales",
        }),
        order: z.string().meta(orderMeta),
        linksToEntry: z.string().meta({
          title: "Links To Entry",
          description: "Only entries that link to the entry with this ID",
        }),
        linksToAsset: z.string().meta({
          title: "Links To Asset",
          description: "Only entries that link to the asset with this ID",
        }),
        query: z.string().meta(queryMeta),
        searchParams: z.record(z.string(), z.string()).meta(searchParamsMeta),
        skip: z.number().int().min(0).meta({
          description: "How many items to skip at the start",
        }),
      })
      .partial()
      .default({})
      .meta(on([...READ, ...CMA], { entry: ["getAll"] })),

    // asset
    assetId: z
      .string()
      .optional()
      .meta({
        ...onAny(
          on(READ, { asset: ["get"] }),
          on(CMA, {
            asset: [
              "create",
              "get",
              "update",
              "delete",
              "process",
              "publish",
              "unpublish",
              "archive",
              "unarchive",
            ],
          }),
        ),
        title: "Asset ID",
        description: "The ID of the asset. For Create it is optional: Contentful makes an ID",
        requiredWhen: {
          operation: [
            "get",
            "update",
            "delete",
            "process",
            "publish",
            "unpublish",
            "archive",
            "unarchive",
          ],
        },
      }),
    locale: z
      .string()
      .optional()
      .meta({
        ...onAny(
          on(READ, { entry: ["get"], asset: ["get"] }),
          on(CMA, { asset: ["create", "update", "process"] }),
        ),
        placeholder: "en-US",
        description:
          "A locale code. For Get, use * for all locales. For Asset, Create and Update, the locale of the title and the file. If empty, the node uses en-US",
      }),
    assetFields: z
      .object({
        title: z.string().meta({ description: "The title of the asset" }),
        description: z.string().meta({ description: "The description of the asset" }),
        fileName: z.string().meta({ description: "The name of the file, such as photo.png" }),
        contentType: z.string().meta({
          title: "File Content Type",
          placeholder: "image/png",
          description: "The MIME type of the file",
        }),
        uploadId: z.string().meta({
          title: "Upload ID",
          description: "The ID that Upload, Create gave. Use it, or File URL",
        }),
        fileUrl: z.string().meta({
          title: "File URL",
          description: "A public URL of the file. Contentful downloads it. Use it, or Upload ID",
        }),
      })
      .partial()
      .default({})
      .meta(on(CMA, { asset: ["create", "update"] })),
    assetFilters: z
      .object({
        select: z.string().meta(selectMeta),
        locale: z.string().meta({
          placeholder: "en-US",
          description: "A locale code. Use * for all locales",
        }),
        order: z.string().meta(orderMeta),
        mimetypeGroup: z
          .enum([
            "attachment",
            "plaintext",
            "image",
            "audio",
            "video",
            "richtext",
            "presentation",
            "spreadsheet",
            "pdfdocument",
            "archive",
            "code",
            "markup",
          ])
          .meta({
            title: "File Type Group",
            labels: {
              attachment: "Attachment",
              plaintext: "Plain Text",
              image: "Image",
              audio: "Audio",
              video: "Video",
              richtext: "Rich Text",
              presentation: "Presentation",
              spreadsheet: "Spreadsheet",
              pdfdocument: "PDF Document",
              archive: "Archive",
              code: "Code",
              markup: "Markup",
            },
            hints: {
              attachment: "An attachment file",
              plaintext: "A plain text file",
              image: "An image file",
              audio: "An audio file",
              video: "A video file",
              richtext: "A rich text file",
              presentation: "A presentation file",
              spreadsheet: "A spreadsheet file",
              pdfdocument: "A PDF file",
              archive: "An archive file, such as a ZIP file",
              code: "A source code file",
              markup: "A markup file, such as HTML or XML",
            },
          }),
        query: z.string().meta(queryMeta),
        searchParams: z.record(z.string(), z.string()).meta(searchParamsMeta),
        skip: z.number().int().min(0).meta({
          description: "How many items to skip at the start",
        }),
      })
      .partial()
      .default({})
      .meta(on([...READ, ...CMA], { asset: ["getAll"] })),

    // upload
    binaryPropertyName: z
      .string()
      .default("data")
      .meta({
        ...on(CMA, { upload: ["create"] }),
        title: "Binary Property",
        description: "The name of the binary property of the input that has the file",
      }),

    // content type
    name: z
      .string()
      .optional()
      .meta({
        ...on(CMA, {
          contentType: ["create", "update"],
          environment: ["create"],
          locale: ["create", "update"],
          tag: ["create", "update"],
          webhook: ["create", "update"],
        }),
        description: "The name of the item",
        requiredWhenShown: true,
      }),
    description: z
      .string()
      .optional()
      .meta({
        ...on(CMA, { contentType: ["create", "update"] }),
        description: "The description of the content type",
      }),
    displayField: z
      .string()
      .optional()
      .meta({
        ...on(CMA, { contentType: ["create", "update"] }),
        description: "The ID of the field that is the title of an entry",
      }),
    contentTypeFields: z
      .string()
      .optional()
      .meta({
        ...on(CMA, { contentType: ["create", "update"] }),
        ui: "code",
        title: "Fields",
        placeholder: '[{"id": "title", "name": "Title", "type": "Symbol"}]',
        description: "A JSON list of field definitions. See the content type of the API",
        requiredWhen: { operation: ["update"] },
      }),
    listFilters: z
      .object({
        select: z.string().meta(selectMeta),
        order: z.string().meta(orderMeta),
        searchParams: z.record(z.string(), z.string()).meta(searchParamsMeta),
        skip: z.number().int().min(0).meta({
          description: "How many items to skip at the start",
        }),
      })
      .partial()
      .default({})
      .meta(
        onAny(
          on(READ, { contentType: ["getAll"], tag: ["getAll"] }),
          on(CMA, { contentType: ["getAll"], tag: ["getAll"] }),
        ),
      ),

    // environment
    sourceEnvironmentId: z
      .string()
      .optional()
      .meta({
        ...on(CMA, { environment: ["create"] }),
        title: "Source Environment ID",
        placeholder: "master",
        description: "Copy the content of this environment. If empty, Contentful uses master",
      }),

    // locale
    localeId: z
      .string()
      .optional()
      .meta({
        ...on(CMA, { locale: ["get", "update", "delete"] }),
        title: "Locale ID",
        description:
          "The ID of the locale. It is not the locale code. Use Locale, Get Many to find it",
        requiredWhenShown: true,
      }),
    code: z
      .string()
      .optional()
      .meta({
        ...on(CMA, { locale: ["create", "update"] }),
        placeholder: "de-DE",
        description: "The locale code",
        requiredWhenShown: true,
      }),
    localeFields: z
      .object({
        fallbackCode: z.string().meta({
          description: "The code of the locale that is used when a value is missing",
        }),
        contentDeliveryApi: z.boolean().meta({
          title: "Use In Delivery API",
          description: "Make the locale available in the Delivery API",
        }),
        contentManagementApi: z.boolean().meta({
          title: "Use In Management API",
          description: "Make the locale available in the editor",
        }),
        optional: z.boolean().meta({
          description: "Entries can have no value for this locale",
        }),
      })
      .partial()
      .default({})
      .meta(on(CMA, { locale: ["create", "update"] })),

    // tag
    tagId: z
      .string()
      .optional()
      .meta({
        ...onAny(
          on(READ, { tag: ["get"] }),
          on(CMA, { tag: ["create", "get", "update", "delete"] }),
        ),
        title: "Tag ID",
        description: "The ID of the tag. For Create it is the ID of the new tag",
        requiredWhenShown: true,
      }),
    tagVisibility: z
      .enum(["public", "private"])
      .default("private")
      .meta({
        ...on(CMA, { tag: ["create"] }),
        title: "Visibility",
        description: "Contentful cannot change the visibility of a tag later",
        labels: { public: "Public", private: "Private" },
        hints: {
          public: "The Delivery API gives the tag",
          private: "Only the Management API gives the tag",
        },
      }),

    // webhook
    webhookId: z
      .string()
      .optional()
      .meta({
        ...on(CMA, { webhook: ["get", "update", "delete"] }),
        title: "Webhook ID",
        description: "The ID of the webhook definition",
        requiredWhenShown: true,
      }),
    webhookUrl: z
      .string()
      .optional()
      .meta({
        ...on(CMA, { webhook: ["create", "update"] }),
        title: "Webhook URL",
        placeholder: "https://…",
        description: "The address that Contentful calls",
        requiredWhenShown: true,
      }),
    topics: z
      .string()
      .optional()
      .meta({
        ...on(CMA, { webhook: ["create", "update"] }),
        placeholder: "Entry.publish, Asset.*",
        description:
          "Topics with commas between. A topic is Type.action. Use * for all types or all actions",
        requiredWhenShown: true,
      }),
    webhookFields: z
      .object({
        active: z.boolean().meta({ description: "Contentful calls the address" }),
        filters: z.string().meta({
          ui: "code",
          description: "A JSON list of filters. See the webhook filters of the API",
        }),
        headers: z.record(z.string(), z.string()).meta({
          ui: "fields",
          description: "Extra headers that Contentful sends. The name is the header name",
        }),
        httpBasicUsername: z.string().meta({ title: "HTTP Basic User Name" }),
        httpBasicPassword: z.string().meta({ title: "HTTP Basic Password" }),
      })
      .partial()
      .default({})
      .meta(on(CMA, { webhook: ["create", "update"] })),

    // sync
    syncType: z
      .enum(SYNC_TYPES)
      .default("all")
      .meta({
        ...on(READ, { sync: ["initial"] }),
        title: "Type",
        labels: {
          all: "All",
          Entry: "Entries",
          Asset: "Assets",
          Deletion: "Deletions",
          DeletedEntry: "Deleted Entries",
          DeletedAsset: "Deleted Assets",
        },
        hints: {
          all: "Entries, assets, and deletions",
          Entry: "Only entries",
          Asset: "Only assets",
          Deletion: "Deleted entries and deleted assets",
          DeletedEntry: "Only deleted entries",
          DeletedAsset: "Only deleted assets",
        },
      }),
    syncContentType: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { source: [...READ], resource: ["sync"], operation: ["initial"], syncType: ["Entry"] },
        ],
        title: "Content Type ID",
        description: "Only entries of this content type",
      }),
    syncToken: z
      .string()
      .optional()
      .meta({
        ...on(READ, { sync: ["next"] }),
        title: "Sync Token",
        description: "The syncToken that an earlier sync gave",
        requiredWhenShown: true,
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

    // versions
    version: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...versioned,
        description:
          "The current version of the item (sys.version). It is sent as X-Contentful-Version. If empty, the node gets the current version first",
      }),
    timeoutMs: z.number().int().min(1).max(300_000).default(30_000),
  })
  .superRefine((config, context) => {
    const operations = OPERATIONS_OF[config.source][config.resource];
    if (!operations?.includes(config.operation)) {
      context.addIssue({
        code: "custom",
        path: ["operation"],
        message: `"${config.resource}.${config.operation}" is not an operation of the ${config.source} API`,
      });
    }
  });

export type ContentfulConfig = z.output<typeof contentfulConfig>;
