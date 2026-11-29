// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { BEEHIIV_CREDENTIAL, beehiivAccess, callBeehiiv } from "./api";
import { BEEHIIV_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const beehiivCredential: CredentialTypeDefinition = {
  type: BEEHIIV_CREDENTIAL,
  label: "beehiiv API key",
  fields: z.object({
    /** From Settings > Integrations > API in beehiiv. */
    apiKey: z.string().min(1).meta({ placeholder: "API key" }),
    /** From Settings > Webhooks in beehiiv. Only the trigger needs it. */
    webhookSecret: z.string().optional().meta({
      title: "Webhook Signing Secret",
      placeholder: "whsec_…",
      description:
        "The signing secret of the webhook endpoint. The trigger needs it to check each request",
    }),
  }),
  secretFields: ["apiKey", "webhookSecret"],
  icon: "Mail01Icon",
  iconUrl: BEEHIIV_ICON,
  async test(credential) {
    const access = beehiivAccess(credential);
    await callBeehiiv(
      access,
      { method: "GET", path: "/publications", query: { limit: 1 } },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
