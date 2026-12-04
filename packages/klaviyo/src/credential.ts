// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callKlaviyo, DEFAULT_REVISION, KLAVIYO_CREDENTIAL, klaviyoAccess } from "./api";
import { KLAVIYO_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const klaviyoCredential: CredentialTypeDefinition = {
  type: KLAVIYO_CREDENTIAL,
  label: "Klaviyo Private Key",
  fields: z.object({
    /** From Klaviyo: Settings, API keys, Private API keys. */
    apiKey: z.string().min(1).meta({ placeholder: "Your private API key" }),
    /** Klaviyo API revision date. */
    revision: z.string().default(DEFAULT_REVISION).meta({
      description: "The Klaviyo API revision date",
      placeholder: DEFAULT_REVISION,
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Mail01Icon",
  iconUrl: KLAVIYO_ICON,
  async test(credential) {
    const access = klaviyoAccess(credential);
    await callKlaviyo(
      access,
      { method: "GET", path: "/api/lists", query: { "page[size]": 1 } },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
