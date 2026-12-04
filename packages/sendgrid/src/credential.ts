// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callSendGrid, SENDGRID_BASE, SENDGRID_CREDENTIAL, sendgridAccess } from "./api";
import { SENDGRID_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const sendgridCredential: CredentialTypeDefinition = {
  type: SENDGRID_CREDENTIAL,
  label: "SendGrid API Key",
  fields: z.object({
    /** API key from SendGrid settings. */
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "SendGrid API key with the permissions this node needs",
      sensitive: true,
    }),
    /** SendGrid API base URL. Use the EU base for EU subusers. */
    baseUrl: z
      .enum([SENDGRID_BASE, "https://api.eu.sendgrid.com"])
      .default(SENDGRID_BASE)
      .meta({
        title: "Base URL",
        description: "Use the EU base URL for SendGrid EU regional subusers",
        labels: {
          [SENDGRID_BASE]: "Global (api.sendgrid.com)",
          "https://api.eu.sendgrid.com": "EU (api.eu.sendgrid.com)",
        },
      }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: SENDGRID_ICON,
  async test(credential) {
    const access = sendgridAccess(credential);
    await callSendGrid(
      access,
      {
        method: "GET",
        path: "/v3/scopes",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
