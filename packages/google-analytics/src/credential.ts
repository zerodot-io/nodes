// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import { ANALYTICS_OAUTH2_CREDENTIAL, ANALYTICS_SCOPE, analyticsToken, callAnalytics } from "./api";
import { ANALYTICS_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

/** Google sign-in. `access_type=offline` and `prompt=consent` give a refresh token. */
export const GOOGLE_OAUTH2: OAuth2Config = {
  authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
  tokenUrl: "https://oauth2.googleapis.com/token",
  scopes: [ANALYTICS_SCOPE],
  authQuery: { access_type: "offline", prompt: "consent" },
  authentication: "body",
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

/** Lists one account summary. A 401 or a 403 throws with the text of Google. */
async function check(credential: ResolvedCredential): Promise<void> {
  const options = { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS };
  await callAnalytics(
    analyticsToken(credential),
    {
      api: "admin",
      method: "GET",
      path: "/v1beta/accountSummaries",
      query: { pageSize: "1" },
      action: "check the credential",
    },
    options,
  );
}

export const analyticsOAuth2Credential: CredentialTypeDefinition = {
  type: ANALYTICS_OAUTH2_CREDENTIAL,
  label: "Google Analytics OAuth2",
  fields: z.object({
    clientId: z.string().min(1).meta({ placeholder: "…apps.googleusercontent.com" }),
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
  oauth2: GOOGLE_OAUTH2,
  icon: "Analytics01Icon",
  iconUrl: ANALYTICS_ICON,
  test: check,
};
