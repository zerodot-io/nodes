// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callZendesk, ZENDESK_CREDENTIAL, zendeskAccess } from "./api";
import { ZENDESK_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const zendeskCredential: CredentialTypeDefinition = {
  type: ZENDESK_CREDENTIAL,
  label: "Zendesk API token",
  fields: z.object({
    /** Zendesk subdomain, for example "mycompany" from mycompany.zendesk.com. */
    subdomain: z.string().min(1).meta({
      title: "Subdomain",
      description: 'Your Zendesk subdomain, for example "mycompany"',
    }),
    /** Agent email address used with the API token. */
    email: z.string().min(1).meta({
      title: "Email",
      description: "Email address of the Zendesk user that owns the API token",
    }),
    /** API token from Zendesk Admin Center. */
    apiToken: z.string().min(1).meta({
      title: "API Token",
      description:
        "API token from Zendesk Admin Center > Apps and integrations > APIs > Zendesk API",
    }),
  }),
  secretFields: ["apiToken"],
  icon: "Key01Icon",
  iconUrl: ZENDESK_ICON,
  async test(credential) {
    const access = zendeskAccess(credential);
    await callZendesk(
      access,
      {
        method: "GET",
        path: "/api/v2/users/me.json",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
