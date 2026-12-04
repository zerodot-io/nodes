// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import { callGraph, graphToken, TEAMS_OAUTH2_CREDENTIAL, TEAMS_SCOPES } from "./api";
import { TEAMS_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

/** Fields that only the server writes, after the user connects the account. */
const OAUTH2_TOKEN_FIELDS = [
  "accessToken",
  "refreshToken",
  "expiresAt",
  "tokenType",
  "grantedScope",
] as const;

const tenantOf = (data: Record<string, unknown>): string => {
  const tenant = typeof data.tenant === "string" ? data.tenant.trim() : "";
  return tenant || "common";
};

/** Microsoft sign-in for the tenant in the credential. */
export function teamsOAuth2(data: Record<string, unknown>): OAuth2Config {
  const tenant = encodeURIComponent(tenantOf(data));
  return {
    authUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
    tokenUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
    scopes: [...TEAMS_SCOPES],
    authQuery: { response_mode: "query" },
    authentication: "body",
    pkce: true,
  };
}

/** Gets a token, then asks Microsoft Graph for the signed-in user. */
async function check(credential: ResolvedCredential): Promise<void> {
  const options = { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS };
  const token = await graphToken(credential, options);
  await callGraph(
    token,
    {
      method: "GET",
      path: "/me",
      query: { $select: "id,displayName" },
      action: "check the credential",
    },
    options,
  );
}

export const teamsOAuth2Credential: CredentialTypeDefinition = {
  type: TEAMS_OAUTH2_CREDENTIAL,
  label: "Microsoft Teams OAuth2",
  fields: z.object({
    tenant: z.string().default("common").meta({
      placeholder: "common",
      description: "Azure AD tenant ID or domain. Use common for multi-tenant apps.",
    }),
    clientId: z.string().min(1).meta({ placeholder: "Application (client) ID" }),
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
  oauth2: teamsOAuth2,
  icon: "Message01Icon",
  iconUrl: TEAMS_ICON,
  test: check,
};
