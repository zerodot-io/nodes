// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { API_DOMAINS, callMailgun, MAILGUN_CREDENTIAL, mailgunAccess } from "./api";
import { MAILGUN_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const mailgunCredential: CredentialTypeDefinition = {
  type: MAILGUN_CREDENTIAL,
  label: "Mailgun API",
  fields: z.object({
    /** The region of the account. Empty means US. */
    apiDomain: z
      .enum(API_DOMAINS)
      .default("api.mailgun.net")
      .meta({
        title: "API Domain",
        labels: {
          "api.mailgun.net": "api.mailgun.net",
          "api.eu.mailgun.net": "api.eu.mailgun.net",
        },
        hints: {
          "api.mailgun.net": "US region",
          "api.eu.mailgun.net": "EU region",
        },
      }),
    /** The sending domain, such as mg.example.com. */
    emailDomain: z.string().min(1).meta({ title: "Email Domain", placeholder: "mg.example.com" }),
    apiKey: z.string().min(1).meta({ title: "API Key", placeholder: "Private API key" }),
    /** From Mailgun, Webhooks page (HTTP webhook signing key). Only the trigger needs it. */
    webhookSigningKey: z.string().min(1).optional().meta({
      title: "Webhook Signing Key",
      description: "Only for the trigger. It checks the signature of each event",
    }),
  }),
  secretFields: ["apiKey", "webhookSigningKey"],
  icon: "Mail01Icon",
  iconUrl: MAILGUN_ICON,
  async test(credential) {
    const access = mailgunAccess(credential);
    await callMailgun(
      access,
      { method: "GET", path: `/v4/domains/${encodeURIComponent(access.emailDomain)}` },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
