// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callMailchimp, MAILCHIMP_CREDENTIAL, mailchimpAccess } from "./api";
import { MAILCHIMP_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const mailchimpCredential: CredentialTypeDefinition = {
  type: MAILCHIMP_CREDENTIAL,
  label: "Mailchimp API key",
  fields: z.object({
    /** From Mailchimp: Profile, Extras, API keys. The end of the key is the data center, such as -us21. */
    apiKey: z.string().min(1).meta({ placeholder: "Your API key, ends with -us21" }),
  }),
  secretFields: ["apiKey"],
  icon: "Mail01Icon",
  iconUrl: MAILCHIMP_ICON,
  async test(credential) {
    const access = mailchimpAccess(credential);
    await callMailchimp(
      access,
      { method: "GET", path: "/ping" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
