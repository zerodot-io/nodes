// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  callHubspot,
  HUBSPOT_DEVELOPER_CREDENTIAL,
  HUBSPOT_OAUTH2_CREDENTIAL,
  HUBSPOT_TOKEN_CREDENTIAL,
  HubspotError,
  hubspotAccess,
} from "./api";
import { HUBSPOT_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

/** The scopes that the node needs. */
export const OAUTH2_SCOPES = [
  "crm.lists.write",
  "crm.objects.contacts.read",
  "crm.objects.contacts.write",
  "crm.objects.companies.read",
  "crm.objects.companies.write",
  "crm.objects.deals.read",
  "crm.objects.deals.write",
  "crm.objects.owners.read",
  "crm.schemas.companies.read",
  "crm.schemas.contacts.read",
  "crm.schemas.deals.read",
  "forms",
  "tickets",
];

export const HUBSPOT_OAUTH2: OAuth2Config = {
  authUrl: "https://app.hubspot.com/oauth/authorize",
  tokenUrl: "https://api.hubapi.com/oauth/v1/token",
  scopes: OAUTH2_SCOPES,
  authQuery: { grant_type: "authorization_code" },
  authentication: "body",
};

/** The scopes of the trigger credential. They are to read the property names. */
export const DEVELOPER_SCOPES = [
  "crm.objects.contacts.read",
  "crm.schemas.contacts.read",
  "crm.objects.companies.read",
  "crm.schemas.companies.read",
  "crm.objects.deals.read",
  "crm.schemas.deals.read",
  "conversations.read",
  "tickets",
];

const HUBSPOT_DEVELOPER_OAUTH2: OAuth2Config = { ...HUBSPOT_OAUTH2, scopes: DEVELOPER_SCOPES };

/** Fields that only the server writes, after the user connects the account. */
const OAUTH2_TOKEN_FIELDS = [
  "accessToken",
  "refreshToken",
  "expiresAt",
  "tokenType",
  "grantedScope",
] as const;

/** Asks for one contact. Any answer that is not 2xx fails the test. */
async function check(credential: Parameters<typeof hubspotAccess>[0]): Promise<void> {
  const access = hubspotAccess(credential);
  await callHubspot(
    access,
    { method: "GET", path: "/crm/v3/objects/contacts", query: { limit: 1 } },
    { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
  );
}

export const hubspotTokenCredential: CredentialTypeDefinition = {
  type: HUBSPOT_TOKEN_CREDENTIAL,
  label: "HubSpot service key",
  fields: z.object({
    /** From HubSpot: Development, Keys, Service keys. */
    appToken: z.string().min(1).meta({ title: "Service Key", placeholder: "pat-na1-…" }),
  }),
  secretFields: ["appToken"],
  icon: "UserGroupIcon",
  iconUrl: HUBSPOT_ICON,
  test: check,
};

export const hubspotOAuth2Credential: CredentialTypeDefinition = {
  type: HUBSPOT_OAUTH2_CREDENTIAL,
  label: "HubSpot OAuth2",
  fields: z.object({
    clientId: z.string().min(1),
    clientSecret: z.string().min(1),
    accessToken: z.string().min(1).optional(),
    refreshToken: z.string().min(1).optional(),
    /** ISO 8601 time. */
    expiresAt: z.iso.datetime().optional(),
    tokenType: z.string().min(1).optional(),
    grantedScope: z.string().optional(),
  }),
  secretFields: ["clientSecret", "accessToken", "refreshToken"],
  serverFields: [...OAUTH2_TOKEN_FIELDS],
  oauth2: HUBSPOT_OAUTH2,
  icon: "UserGroupIcon",
  iconUrl: HUBSPOT_ICON,
  test: check,
};

/** The credential of an app. The trigger uses it for the webhook settings and the signature. */
export const hubspotDeveloperCredential: CredentialTypeDefinition = {
  type: HUBSPOT_DEVELOPER_CREDENTIAL,
  label: "HubSpot developer API",
  fields: z.object({
    /** The key of the developer account. It sets the webhook settings of the app. */
    apiKey: z.string().min(1).meta({ title: "Developer API Key" }),
    appId: z.string().min(1).meta({ title: "App ID" }),
    /** Only for the OAuth2 sign-in that loads property names in the editor. */
    clientId: z.string().min(1).optional().meta({ title: "Client ID" }),
    /** HubSpot signs each webhook request with the client secret of the app. */
    clientSecret: z.string().min(1).meta({ title: "Client Secret" }),
    accessToken: z.string().min(1).optional(),
    refreshToken: z.string().min(1).optional(),
    /** ISO 8601 time. */
    expiresAt: z.iso.datetime().optional(),
    tokenType: z.string().min(1).optional(),
    grantedScope: z.string().optional(),
  }),
  secretFields: ["apiKey", "clientSecret", "accessToken", "refreshToken"],
  serverFields: [...OAUTH2_TOKEN_FIELDS],
  // The sign-in is only to load the property names of the trigger in the editor.
  oauth2: HUBSPOT_DEVELOPER_OAUTH2,
  icon: "UserGroupIcon",
  iconUrl: HUBSPOT_ICON,
  async test({ data }) {
    const appId = typeof data.appId === "string" ? data.appId.trim() : "";
    const key = typeof data.apiKey === "string" ? data.apiKey.trim() : "";
    if (!appId || !key) throw new Error("The credential needs an app ID and a developer API key");
    try {
      await callHubspot(
        { kind: "hapikey", key },
        { method: "GET", path: `/webhooks/v3/${encodeURIComponent(appId)}/settings` },
        { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
      );
    } catch (error) {
      // An app with no webhook settings gives 404. The key and the app ID are fine then.
      if (error instanceof HubspotError && error.status === 404) return;
      if (error instanceof HubspotError && (error.status === 401 || error.status === 403)) {
        throw new Error("HubSpot did not accept the developer API key for this app");
      }
      throw error;
    }
  },
};
