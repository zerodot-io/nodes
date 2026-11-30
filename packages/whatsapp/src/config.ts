// SPDX-License-Identifier: AGPL-3.0-only
import { FORM_FIELD_TYPES } from "@zerodot/node-sdk";
import { z } from "zod";

// Resource and operation names follow the WhatsApp Business Cloud API.

export const RESOURCES = ["message", "media"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  message: ["send", "sendAndWait", "sendTemplate"],
  media: ["mediaUpload", "mediaUrlGet", "mediaDelete"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = Object.values(OPERATIONS_OF).flat() as [string, ...string[]];

export const MESSAGE_TYPES = [
  "audio",
  "contacts",
  "document",
  "image",
  "location",
  "text",
  "video",
] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

/** The message types that send a file. */
export const MEDIA_TYPES = ["audio", "document", "image", "video"] as const;

const media = [...MEDIA_TYPES];

const contactKind = z.enum(["HOME", "WORK"]);

const contactName = z.object({
  data: z
    .object({
      formatted_name: z.string(),
      first_name: z.string(),
      last_name: z.string(),
      middle_name: z.string(),
      suffix: z.string(),
      prefix: z.string(),
    })
    .partial(),
});

/**
 * The extra fields. Each field belongs to one message type or operation. The collections have
 * the shape of the fixed collections of the editor: the list is under a key with the item name.
 */
export const additionalFields = z
  .object({
    // contacts
    addresses: z.object({
      address: z.array(
        z
          .object({
            type: contactKind,
            street: z.string(),
            city: z.string(),
            state: z.string(),
            zip: z.string(),
            country: z.string(),
            country_code: z.string(),
          })
          .partial(),
      ),
    }),
    birthday: z.string(),
    emails: z.object({
      data: z.array(z.object({ type: contactKind, email: z.string() }).partial()),
    }),
    organization: z.object({
      data: z.object({ company: z.string(), department: z.string(), title: z.string() }).partial(),
    }),
    phones: z.object({
      data: z.array(
        z
          .object({
            type: z.enum(["CELL", "HOME", "IPHONE", "MAIN", "WORK"]),
            phone: z.string(),
            whatsapp_user_id: z.string(),
          })
          .partial(),
      ),
    }),
    urls: z.object({
      url: z.array(z.object({ type: contactKind, url: z.string() }).partial()),
    }),
    // location
    nameAndAddress: z.object({ name: z.string(), address: z.string() }).partial(),
    // text
    previewUrl: z.boolean(),
    // image, video, audio, document
    mediaFilename: z.string(),
    mediaCaption: z.string(),
    // media upload
    mediaFileName: z.string(),
  })
  .partial();

const parameterType = z.enum(["text", "currency", "date_time"]);

const templateParameter = z
  .object({
    type: parameterType,
    text: z.string(),
    /** The ISO 4217 code, such as USD. */
    code: z.string(),
    /** The amount in the normal unit. The node sends it times 1000. */
    amount_1000: z.number(),
    date_time: z.string(),
    fallback_value: z.string(),
  })
  .partial();

const headerParameter = z
  .object({
    type: z.enum(["text", "currency", "date_time", "image"]),
    text: z.string(),
    code: z.string(),
    amount_1000: z.number(),
    date_time: z.string(),
    fallback_value: z.string(),
    imageLink: z.string(),
  })
  .partial();

const templateComponent = z
  .object({
    type: z.enum(["body", "button", "header"]).default("body"),
    bodyParameters: z.object({ parameter: z.array(templateParameter) }).partial(),
    sub_type: z.enum(["quick_reply", "url"]).default("quick_reply"),
    index: z.number().int().min(0).max(2).default(0),
    buttonParameters: z
      .object({
        parameter: z
          .object({
            type: z.enum(["payload", "text"]).default("payload"),
            payload: z.string(),
            text: z.string(),
          })
          .partial(),
      })
      .partial(),
    headerParameters: z.object({ parameter: z.array(headerParameter) }).partial(),
  })
  .partial();

const approvalOptions = z
  .object({
    approvalType: z.enum(["single", "double"]).default("single"),
    approveLabel: z.string().default("✓ Approve"),
    disapproveLabel: z.string().default("✗ Decline"),
  })
  .partial();

const formFields = z.array(
  z.object({
    fieldLabel: z.string(),
    fieldType: z.enum(FORM_FIELD_TYPES).optional(),
    placeholder: z.string().optional(),
    requiredField: z.boolean().optional(),
    fieldOptions: z.object({ values: z.array(z.object({ option: z.string() })) }).optional(),
  }),
);

const on = (...conditions: Record<string, unknown[]>[]) => ({ showWhen: conditions });

export const whatsappConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("message")
      .meta({
        labels: { message: "Message", media: "Media" },
        hints: {
          message: "Send a message or a template, or send and wait for an answer",
          media: "Upload, get, or delete a file that WhatsApp keeps",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("sendTemplate")
      .meta({
        labels: {
          send: "Send",
          sendAndWait: "Send and Wait for Response",
          sendTemplate: "Send Template",
          mediaUpload: "Upload",
          mediaUrlGet: "Download",
          mediaDelete: "Delete",
        },
        hints: {
          send: "Send a text, a file, a location, or a contact",
          sendAndWait: "Send a message with links, and pause the workflow until the user answers",
          sendTemplate: "Send a message template that Meta approved",
          mediaUpload: "Upload a file from the binary data of the input",
          mediaUrlGet: "Get the URL and the details of a file",
          mediaDelete: "Delete a file",
        },
      }),
    apiVersion: z
      .string()
      .regex(/^v\d+\.\d+$/)
      .default("v23.0")
      .meta({ description: "The Graph API version, such as v23.0" }),
    phoneNumberId: z
      .string()
      .optional()
      .meta({
        ...on({ resource: ["message"] }, { resource: ["media"], operation: ["mediaUpload"] }),
        loadOptions: "getPhoneNumbers",
        title: "Sender Phone Number (or ID)",
        description:
          "ID of the phone number of the business account. The messages come from it, and the files go to it",
        requiredWhenShown: true,
      }),
    recipientPhoneNumber: z
      .string()
      .optional()
      .meta({
        ...on({ resource: ["message"] }),
        title: "Recipient's Phone Number",
        description:
          "Phone number of the recipient of the message. Include the country code. The characters + - ( ) are removed",
        requiredWhenShown: true,
      }),
    messageType: z
      .enum(MESSAGE_TYPES)
      .default("text")
      .meta({
        ...on({ resource: ["message"], operation: ["send"] }),
        title: "Message Type",
        labels: {
          audio: "Audio",
          contacts: "Contacts",
          document: "Document",
          image: "Image",
          location: "Location",
          text: "Text",
          video: "Video",
        },
      }),
    // contacts
    name: contactName.optional().meta({
      ...on({ operation: ["send"], messageType: ["contacts"] }),
      description: "The name of the contact. The formatted name is needed",
    }),
    // location
    longitude: z
      .number()
      .min(-180)
      .max(180)
      .optional()
      .meta({ ...on({ operation: ["send"], messageType: ["location"] }), requiredWhenShown: true }),
    latitude: z
      .number()
      .min(-90)
      .max(90)
      .optional()
      .meta({ ...on({ operation: ["send"], messageType: ["location"] }), requiredWhenShown: true }),
    // text
    textBody: z
      .string()
      .optional()
      .meta({
        ...on({ operation: ["send"], messageType: ["text"] }),
        ui: "textarea",
        description: "The body of the message (at most 4096 characters)",
        requiredWhenShown: true,
      }),
    // media
    mediaPath: z
      .enum(["useMediaLink", "useMediaId", "useBinaryData"])
      .default("useMediaLink")
      .meta({
        ...on({ operation: ["send"], messageType: media }),
        title: "Take File From",
        labels: {
          useMediaLink: "Link",
          useMediaId: "WhatsApp Media",
          useBinaryData: "Binary Data",
        },
        hints: {
          useMediaLink: "WhatsApp downloads the file, so you do not upload it first",
          useMediaId: "The ID of a file that you already uploaded to WhatsApp",
          useBinaryData: "Upload the binary data of the input, and send it",
        },
      }),
    mediaLink: z
      .string()
      .optional()
      .meta({
        ...on({ operation: ["send"], messageType: media, mediaPath: ["useMediaLink"] }),
        title: "Link",
        description: "Link of the file to send",
        requiredWhenShown: true,
      }),
    mediaId: z
      .string()
      .optional()
      .meta({
        ...on({ operation: ["send"], messageType: media, mediaPath: ["useMediaId"] }),
        title: "ID",
        description: "ID of the file to send",
        requiredWhenShown: true,
      }),
    mediaGetId: z
      .string()
      .optional()
      .meta({
        ...on({ operation: ["mediaUrlGet"] }),
        title: "Media ID",
        description: "The ID of the media",
        requiredWhenShown: true,
      }),
    mediaDeleteId: z
      .string()
      .optional()
      .meta({
        ...on({ operation: ["mediaDelete"] }),
        title: "Media ID",
        description: "The ID of the media",
        requiredWhenShown: true,
      }),
    mediaPropertyName: z
      .string()
      .default("data")
      .meta({
        ...on(
          { operation: ["send"], messageType: media, mediaPath: ["useBinaryData"] },
          { resource: ["media"], operation: ["mediaUpload"] },
        ),
        title: "Property Name",
        description: "The property of `binary` in the input that holds the file",
      }),
    mediaFilename: z
      .string()
      .optional()
      .meta({
        ...on({ operation: ["send"], messageType: ["document"], mediaPath: ["useMediaId"] }),
        requiredWhenShown: true,
        title: "Filename",
        description: "The name of the file. It is needed when you use a file ID",
      }),
    // sendTemplate
    template: z
      .string()
      .optional()
      .meta({
        ...on({ operation: ["sendTemplate"] }),
        loadOptions: "getTemplates",
        description:
          "Pick a template, or type one in the format name|language, for example hello_world|en_US",
        requiredWhenShown: true,
      }),
    components: z
      .object({ component: z.array(templateComponent) })
      .partial()
      .optional()
      .meta(on({ operation: ["sendTemplate"] })),
    // sendAndWait
    message: z
      .string()
      .optional()
      .meta({
        ...on({ operation: ["sendAndWait"] }),
        ui: "textarea",
        description: "The message to send. The links to answer come after it",
        requiredWhenShown: true,
      }),
    responseType: z
      .enum(["approval", "freeText", "customForm"])
      .default("approval")
      .meta({
        ...on({ operation: ["sendAndWait"] }),
        title: "Response Type",
        labels: { approval: "Approval", freeText: "Free Text", customForm: "Custom Form" },
        hints: {
          approval: "The user opens an approve or decline link",
          freeText: "The user writes an answer in text",
          customForm: "The user fills in a form with the fields that you set",
        },
      }),
    approvalOptions: approvalOptions
      .optional()
      .meta(on({ operation: ["sendAndWait"], responseType: ["approval"] })),
    formFields: formFields
      .optional()
      .meta(on({ operation: ["sendAndWait"], responseType: ["customForm"] })),
    options: z
      .object({
        messageButtonLabel: z.string(),
        responseFormTitle: z.string(),
        responseFormDescription: z.string(),
        responseFormButtonLabel: z.string(),
        limitWaitTimeHours: z.number().min(0.01).max(720),
      })
      .partial()
      .optional()
      .meta({
        ...on({ operation: ["sendAndWait"] }),
        ui: "collection",
        description: "limitWaitTimeHours: how long to wait for an answer. Default 168 (7 days).",
      }),
    additionalFields: additionalFields.default({}).meta({
      ...on({ operation: ["send"] }, { resource: ["media"], operation: ["mediaUpload"] }),
      ui: "collection",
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

export type WhatsAppConfig = z.output<typeof whatsappConfig>;
