// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  accountsDomain,
  callZoho,
  REGION_LABELS,
  ZOHO_CRM_CREDENTIAL,
  ZOHO_REGIONS,
  zohoAccess,
  zohoRegion,
} from "./api";
import { ZOHO_CRM_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const OAUTH2_SCOPES = [
  "ZohoCRM.modules.leads.ALL",
  "ZohoCRM.modules.contacts.ALL",
  "ZohoCRM.modules.accounts.ALL",
  "ZohoCRM.modules.deals.ALL",
  "ZohoCRM.users.READ",
];

const OAUTH2_TOKEN_FIELDS = [
  "accessToken",
  "refreshToken",
  "expiresAt",
  "tokenType",
  "apiDomain",
] as const;

/** Region-specific Zoho accounts server for authorization and token exchange. */
export function zohoOAuth2(data: Record<string, unknown>): OAuth2Config {
  const domain = accountsDomain(zohoRegion(data.region));
  return {
    authUrl: `https://${domain}/oauth/v2/auth`,
    tokenUrl: `https://${domain}/oauth/v2/token`,
    scopes: OAUTH2_SCOPES,
    authQuery: { access_type: "offline", prompt: "consent" },
    authentication: "body",
  };
}

export const zohoCrmCredential: CredentialTypeDefinition = {
  type: ZOHO_CRM_CREDENTIAL,
  label: "Zoho CRM OAuth2",
  fields: z.object({
    region: z.enum(ZOHO_REGIONS).default("us").meta({
      title: "Region",
      labels: REGION_LABELS,
      description: "The Zoho data center where your CRM account is hosted",
    }),
    clientId: z.string().min(1).meta({ title: "Client ID" }),
    clientSecret: z.string().min(1).meta({ title: "Client Secret" }),
    accessToken: z.string().min(1).optional(),
    refreshToken: z.string().min(1).optional(),
    /** ISO 8601 time. */
    expiresAt: z.iso.datetime().optional(),
    tokenType: z.string().min(1).optional(),
    /** API domain returned by Zoho token response, for example https://www.zohoapis.com. */
    apiDomain: z.string().optional().meta({
      title: "API Domain",
      description: "Optional. Filled from the Zoho token response when available",
    }),
  }),
  secretFields: ["clientSecret", "accessToken", "refreshToken"],
  serverFields: [...OAUTH2_TOKEN_FIELDS],
  oauth2: zohoOAuth2,
  icon: "UserGroupIcon",
  iconUrl: ZOHO_CRM_ICON,
  async test(credential) {
    const access = zohoAccess(credential);
    await callZoho(
      access,
      { method: "GET", path: "/crm/v8/users", query: { type: "CurrentUser" } },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
