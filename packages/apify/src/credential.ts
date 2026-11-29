// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import { APIFY_API_CREDENTIAL, APIFY_OAUTH2_CREDENTIAL, apifyAccess, callApify } from "./api";
import { APIFY_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

/** Apify sign-in. The client sends its ID and secret in a header. The flow uses PKCE. */
export const APIFY_OAUTH2: OAuth2Config = {
  authUrl: "https://console.apify.com/authorize/oauth",
  tokenUrl: "https://console-backend.apify.com/oauth/apps/token",
  scopes: ["profile", "full_api_access"],
  authentication: "header",
  pkce: true,
};

/** Fields that only the server writes, after the user connects the account. */
const OAUTH2_TOKEN_FIELDS = [
  "accessToken",
  "refreshToken",
  "expiresAt",
  "tokenType",
  "grantedScope",
] as const;

/** Asks Apify who the account is. A 401 throws with the text of Apify. */
async function check(credential: ResolvedCredential): Promise<void> {
  const access = apifyAccess(credential);
  await callApify(
    access,
    { method: "GET", path: "/v2/users/me" },
    { signal: AbortSignal.timeout(TIMEOUT_MS) },
  );
}

export const apifyApiCredential: CredentialTypeDefinition = {
  type: APIFY_API_CREDENTIAL,
  label: "Apify API key",
  fields: z.object({
    /** From Apify Console: Settings, API & Integrations. Apify shows a new token one time only. */
    apiKey: z.string().min(1).meta({ placeholder: "Your Apify API token" }),
  }),
  secretFields: ["apiKey"],
  icon: "Globe02Icon",
  iconUrl: APIFY_ICON,
  test: check,
};

export const apifyOAuth2Credential: CredentialTypeDefinition = {
  type: APIFY_OAUTH2_CREDENTIAL,
  label: "Apify OAuth2",
  fields: z.object({
    clientId: z.string().min(1),
    /** A PKCE client can work without a secret. */
    clientSecret: z.string().min(1).optional(),
    accessToken: z.string().min(1).optional(),
    refreshToken: z.string().min(1).optional(),
    /** ISO 8601 time. */
    expiresAt: z.iso.datetime().optional(),
    tokenType: z.string().min(1).optional(),
    grantedScope: z.string().optional(),
  }),
  secretFields: ["clientSecret", "accessToken", "refreshToken"],
  serverFields: [...OAUTH2_TOKEN_FIELDS],
  oauth2: APIFY_OAUTH2,
  icon: "Globe02Icon",
  iconUrl: APIFY_ICON,
  test: check,
};
