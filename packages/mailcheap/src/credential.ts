// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callMailcheap, MAILCHEAP_CREDENTIAL, mailcheapAccess } from "./api";
import { MAILCHEAP_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const mailcheapCredential: CredentialTypeDefinition = {
  type: MAILCHEAP_CREDENTIAL,
  label: "MailCheap API key",
  fields: z.object({
    /** From the API keys page of the MailCheap dashboard. MailCheap shows it only once. */
    apiKey: z.string().min(1).meta({ title: "API Key", placeholder: "mc_…" }),
  }),
  secretFields: ["apiKey"],
  icon: "Mail01Icon",
  iconUrl: MAILCHEAP_ICON,
  async test(credential) {
    const access = mailcheapAccess(credential);
    // A read of the newsletters works with every full access key.
    await callMailcheap(
      access,
      { method: "GET", path: "/newsletters" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
