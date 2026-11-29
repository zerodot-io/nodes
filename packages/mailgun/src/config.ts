// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// The fields of the first level are the fields of the Send Email node of other tools.
// The extra settings are in `options`.

export const TRACKING = ["default", "yes", "no"] as const;
export const TRACKING_CLICKS = ["default", "yes", "no", "htmlonly"] as const;

export const mailgunConfig = z.object({
  fromEmail: z.string().min(1).meta({
    title: "From Email",
    placeholder: "Admin <admin@example.com>",
    description:
      "Email address of the sender. You can also give a name: Nathan Doe <nate@example.com>",
  }),
  toEmail: z.string().min(1).meta({
    title: "To Email",
    placeholder: "info@example.com",
    description:
      "Email address of the recipient. Separate many addresses with commas. A name is also possible: Nathan Doe <nate@example.com>",
  }),
  ccEmail: z.string().optional().meta({
    title: "CC Email",
    placeholder: "cc@example.com",
    description: "Email address of the CC recipient. Separate many addresses with commas",
  }),
  bccEmail: z.string().optional().meta({
    title: "BCC Email",
    placeholder: "bcc@example.com",
    description: "Email address of the BCC recipient. Separate many addresses with commas",
  }),
  subject: z.string().default("").meta({
    title: "Subject",
    placeholder: "My subject line",
    description: "Subject line of the email",
  }),
  text: z.string().optional().meta({
    title: "Text",
    description: "Plain text message of the email",
  }),
  html: z.string().optional().meta({
    title: "HTML",
    ui: "code",
    description: "HTML message of the email",
  }),
  attachments: z.string().optional().meta({
    title: "Attachments",
    placeholder: "data, data2",
    description:
      "Names of the binary properties that have the data to add as attachments. Separate many names with commas",
  }),
  options: z
    .object({
      replyTo: z.string().meta({
        title: "Reply To",
        description: "The address for the replies",
      }),
      tags: z.string().meta({
        description: "Tags for the message, with commas between. A message can have at most 3 tags",
      }),
      deliveryTime: z.string().meta({
        title: "Delivery Time",
        description:
          "Send the message later. Use a date and time, such as 2030-01-31T10:00:00Z. The limit is 3 days (7 days for a paid plan)",
      }),
      tracking: z.enum(TRACKING).meta({
        description: "Turn click and open tracking on or off for this message",
        labels: { default: "Domain Setting", yes: "On", no: "Off" },
      }),
      trackingClicks: z.enum(TRACKING_CLICKS).meta({
        title: "Click Tracking",
        labels: { default: "Domain Setting", yes: "On", no: "Off", htmlonly: "HTML Only" },
      }),
      trackingOpens: z.enum(TRACKING).meta({
        title: "Open Tracking",
        labels: { default: "Domain Setting", yes: "On", no: "Off" },
      }),
      testMode: z.boolean().meta({
        title: "Test Mode",
        description: "Mailgun accepts the message but does not deliver it",
      }),
      requireTls: z.boolean().meta({
        title: "Require TLS",
        description: "Deliver the message only on a TLS connection",
      }),
      customHeaders: z.string().meta({
        title: "Custom Headers",
        ui: "code",
        description: 'A JSON object, such as {"X-My-Header": "value"}',
      }),
      customVariables: z.string().meta({
        title: "Custom Variables",
        ui: "code",
        description:
          'A JSON object, such as {"order": 12}. The variables come back in the events of the message',
      }),
      template: z.string().meta({
        description:
          "The name of a stored template. The template replaces Text and HTML. Text and HTML are then optional",
      }),
      templateVersion: z.string().meta({
        title: "Template Version",
        description: "The tag of a version of the template. Empty means the active version",
      }),
      templateVariables: z.string().meta({
        title: "Template Variables",
        ui: "code",
        description: 'A JSON object, such as {"name": "Ann"}',
      }),
    })
    .partial()
    .default({})
    .meta({ title: "Options" }),
  timeoutMs: z.number().int().min(1).max(300_000).default(30_000),
});

export type MailgunConfig = z.output<typeof mailgunConfig>;
