// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { BREVO_CREDENTIAL, brevoAccess, callBrevo } from "./api";
import { BREVO_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const brevoCredential: CredentialTypeDefinition = {
  type: BREVO_CREDENTIAL,
  label: "Brevo API key",
  fields: z.object({
    /** From Brevo SMTP & API settings. */
    apiKey: z.string().min(1).meta({ placeholder: "API key" }),
  }),
  secretFields: ["apiKey"],
  icon: "Mail01Icon",
  iconUrl: BREVO_ICON,
  async test(credential) {
    const access = brevoAccess(credential);
    await callBrevo(
      access,
      { method: "GET", path: "/account" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
