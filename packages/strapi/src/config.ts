// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the Strapi REST API (Strapi 5, and Strapi 4).

export const RESOURCES = ["entry", "singleType", "media", "user", "role", "auth"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  entry: ["create", "get", "getAll", "update", "delete"],
  singleType: ["get", "update", "delete"],
  media: ["getAll", "get", "update", "delete", "upload"],
  user: ["create", "get", "getAll", "update", "delete", "me", "count"],
  role: ["getAll", "get"],
  auth: [
    "login",
    "register",
    "forgotPassword",
    "resetPassword",
    "changePassword",
    "sendEmailConfirmation",
  ],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const STATUSES = ["", "published", "draft"] as const;
export const PAGINATION_MODES = ["page", "offset"] as const;
export const FILE_SOURCES = ["binary", "url"] as const;

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

const isList = on({
  entry: ["getAll"],
  media: ["getAll"],
  user: ["getAll"],
  role: ["getAll"],
});

export const strapiConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("entry")
      .meta({
        labels: {
          entry: "Entry",
          singleType: "Single Type",
          media: "Media",
          user: "User",
          role: "Role",
          auth: "Authentication",
        },
        hints: {
          entry: "Create, get, list, update, or delete an entry of a collection type",
          singleType: "Get, update, or delete the document of a single type",
          media: "List, get, update, delete, or upload files in the media library",
          user: "Manage the users of the Users & Permissions plugin",
          role: "Get the roles of the Users & Permissions plugin",
          auth: "Log in, register, and reset or change a password",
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
          upload: "Upload",
          me: "Get Current User",
          count: "Count",
          login: "Log In",
          register: "Register",
          forgotPassword: "Forgot Password",
          resetPassword: "Reset Password",
          changePassword: "Change Password",
          sendEmailConfirmation: "Send Email Confirmation",
        },
        hints: {
          create: "Create a new item",
          get: "Get one item by its ID",
          getAll: "Get many items",
          update: "Change an item",
          delete: "Delete an item. This cannot be undone",
          upload: "Upload a file to the media library, or to a field of an entry",
          me: "Get the user that owns the JWT. An API token cannot do this",
          count: "Count the users",
          login: "Log in with an email or a user name, and get a JWT",
          register: "Make a new user with the Authenticated role, and get a JWT",
          forgotPassword: "Send the email with the code to reset a password",
          resetPassword: "Set a new password with the code from the email",
          changePassword: "Change the password of the user that owns the JWT",
          sendEmailConfirmation: "Send the email to confirm the address of a user again",
        },
      }),

    // entry and single type
    contentType: z
      .string()
      .optional()
      .meta({
        ...on({ entry: ["create", "get", "getAll", "update", "delete"] }),
        title: "Content Type",
        placeholder: "articles",
        description:
          "The plural API ID of the collection type. You see it in the Content-Type Builder",
        requiredWhenShown: true,
      }),
    singleType: z
      .string()
      .optional()
      .meta({
        ...on({ singleType: ["get", "update", "delete"] }),
        title: "Single Type",
        placeholder: "homepage",
        description: "The singular API ID of the single type",
        requiredWhenShown: true,
      }),
    documentId: z
      .string()
      .optional()
      .meta({
        ...on({ entry: ["get", "update", "delete"] }),
        title: "Document ID",
        description: "The documentId of the entry. In Strapi 4 this is the numeric ID",
        requiredWhenShown: true,
      }),
    dataJson: z
      .string()
      .default("{}")
      .meta({
        ...on({ entry: ["create", "update"], singleType: ["update"] }),
        ui: "code",
        title: "Data (JSON)",
        description: 'A JSON object with the fields. The node sends it as {"data": …}',
      }),
    queryOptions: z
      .object({
        populate: z.string().meta({
          description:
            "* for all relations, names with commas between, or a JSON object for a deep populate",
        }),
        fields: z
          .string()
          .meta({ description: "Names of the fields to return, with commas between" }),
        locale: z.string().meta({
          placeholder: "en",
          description: "The locale code. It needs the Internationalization plugin",
        }),
        status: z.enum(STATUSES).meta({
          labels: { "": "Default", published: "Published", draft: "Draft" },
          hints: {
            "": "Strapi 5: read the published version, and a write publishes the entry. Strapi 4: read the published version, and a write stays a draft unless data has publishedAt",
            published:
              "Strapi 5: the published version. Strapi 4: publicationState live, for a read only",
            draft:
              "Strapi 5: the draft version, and a write saves a draft. Strapi 4: publicationState preview, for a read only. A write in Strapi 4 does not use it",
          },
        }),
      })
      .partial()
      .default({})
      .meta(
        on({
          entry: ["create", "get", "getAll", "update", "delete"],
          singleType: ["get", "update", "delete"],
        }),
      ),
    simplify: z
      .boolean()
      .default(true)
      .meta({
        ...on({
          entry: ["create", "get", "getAll", "update", "delete"],
          singleType: ["get", "update", "delete"],
        }),
        description:
          "Strapi 4 only. Move the fields of attributes to the top of each entry. Relations stay as Strapi gives them",
      }),
    listOptions: z
      .object({
        filtersJson: z.string().meta({
          title: "Filters (JSON)",
          ui: "code",
          description:
            'A JSON object. Example: {"title": {"$contains": "news"}}. Strapi filter operators start with $',
        }),
        filterFields: z.record(z.string(), z.unknown()).meta({
          ui: "fields",
          title: "Filters (Key And Value)",
          description:
            "The name is a field, for example title. It means $eq. Use title[$contains] or author[name][$eq] for other operators",
        }),
        sort: z.string().meta({
          description: "Fields with commas between. Add :asc or :desc, for example title:desc",
        }),
        paginationMode: z.enum(PAGINATION_MODES).meta({
          title: "Pagination",
          description: "Only for entries. Users and files always use Start And Limit",
          labels: { page: "Page", offset: "Start And Limit" },
          hints: {
            page: "Use pagination[page] and pagination[pageSize]",
            offset: "Use pagination[start] and pagination[limit]",
          },
        }),
        start: z.number().int().min(0).meta({
          title: "Start",
          description: "The first item to read. It is for Start And Limit, and for users and files",
        }),
      })
      .partial()
      .default({})
      .meta(on({ entry: ["getAll"], media: ["getAll"], user: ["getAll", "count"] })),

    // media
    fileId: z
      .string()
      .optional()
      .meta({
        ...on({ media: ["get", "update", "delete"] }),
        title: "File ID",
        description: "The numeric ID of the file. The upload routes do not take a documentId",
        requiredWhenShown: true,
      }),
    fileSource: z
      .enum(FILE_SOURCES)
      .default("binary")
      .meta({
        ...on({ media: ["upload"] }),
        title: "File From",
        labels: { binary: "Binary Data", url: "URL" },
        hints: {
          binary: "Upload a file that an earlier node made",
          url: "Download a file from an address and upload it",
        },
      }),
    binaryPropertyName: z
      .string()
      .default("data")
      .meta({
        showWhen: [{ resource: ["media"], operation: ["upload"], fileSource: ["binary"] }],
        title: "Binary Property",
        description: "The name of the binary property in the input",
      }),
    fileUrl: z
      .string()
      .optional()
      .meta({
        showWhen: [{ resource: ["media"], operation: ["upload"], fileSource: ["url"] }],
        title: "File URL",
        placeholder: "https://example.com/image.png",
        requiredWhenShown: true,
      }),
    fileInfo: z
      .object({
        name: z.string(),
        alternativeText: z.string(),
        caption: z.string(),
      })
      .partial()
      .default({})
      .meta(on({ media: ["upload", "update"] })),
    uploadLink: z
      .object({
        ref: z.string().meta({
          title: "Model UID",
          placeholder: "api::restaurant.restaurant",
          description: "The UID of the content type of the entry",
        }),
        refId: z.string().meta({
          title: "Entry ID",
          description: "The numeric ID of the entry. The upload routes do not take a documentId",
        }),
        field: z.string().meta({ description: "The name of the media field of the entry" }),
        source: z.string().meta({ description: "The plugin of the model. It is not common" }),
        path: z.string().meta({
          description: "The folder for the file. Only the AWS S3 upload provider uses it",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ media: ["upload"] }), title: "Link To Entry" }),

    // user
    userId: z
      .string()
      .optional()
      .meta({
        ...on({ user: ["get", "update", "delete"] }),
        title: "User ID",
        description: "The numeric ID of the user",
        requiredWhenShown: true,
      }),
    userFields: z
      .object({
        username: z.string(),
        email: z.string(),
        password: z.string(),
        role: z.string().meta({ description: "The ID of the role" }),
        confirmed: z.boolean(),
        blocked: z.boolean(),
        extraJson: z.string().meta({
          title: "Other Fields (JSON)",
          ui: "code",
          description: "A JSON object with other fields of the user",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ user: ["create", "update"] }), title: "User Fields" }),
    userOptions: z
      .object({
        populate: z.string().meta({
          description: "Relations to add, for example role, with commas between. Or *",
        }),
      })
      .partial()
      .default({})
      .meta(on({ user: ["get", "getAll", "me"] })),
    userJwt: z
      .string()
      .optional()
      .meta({
        ...on({ user: ["me"], auth: ["changePassword"] }),
        title: "User JWT",
        description:
          "The JWT of the user, for example from Log In. A password credential does not need it. An API token credential does",
      }),
    roleId: z
      .string()
      .optional()
      .meta({
        ...on({ role: ["get"] }),
        title: "Role ID",
        description: "The numeric ID of the role",
        requiredWhenShown: true,
      }),

    // auth
    identifier: z
      .string()
      .optional()
      .meta({
        ...on({ auth: ["login"] }),
        title: "Email Or Username",
        requiredWhenShown: true,
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...on({ auth: ["register", "forgotPassword", "sendEmailConfirmation"] }),
        requiredWhenShown: true,
      }),
    username: z
      .string()
      .optional()
      .meta({ ...on({ auth: ["register"] }), requiredWhenShown: true }),
    password: z
      .string()
      .optional()
      .meta({
        ...on({ auth: ["login", "register", "resetPassword", "changePassword"] }),
        requiredWhenShown: true,
      }),
    passwordConfirmation: z
      .string()
      .optional()
      .meta({ ...on({ auth: ["resetPassword", "changePassword"] }), requiredWhenShown: true }),
    currentPassword: z
      .string()
      .optional()
      .meta({ ...on({ auth: ["changePassword"] }), requiredWhenShown: true }),
    code: z
      .string()
      .optional()
      .meta({
        ...on({ auth: ["resetPassword"] }),
        description: "The code from the reset email",
        requiredWhenShown: true,
      }),
    registerExtraJson: z
      .string()
      .default("{}")
      .meta({
        ...on({ auth: ["register"] }),
        ui: "code",
        title: "Other Fields (JSON)",
        description:
          "A JSON object with more fields. Strapi accepts only the fields in register.allowedFields",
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

export type StrapiConfig = z.output<typeof strapiConfig>;
