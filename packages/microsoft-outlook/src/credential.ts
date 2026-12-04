// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import { callGraph, GRAPH_SCOPE, graphToken, OUTLOOK_OAUTH2_CREDENTIAL } from "./api";
import { OUTLOOK_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

const tenantOf = (data: Record<string, unknown>): string => {
  const tenant = typeof data.tenant === "string" ? data.tenant.trim() : "";
  return tenant || "common";
};

/** Microsoft sign-in for the tenant in the credential. `offline_access` gives a refresh token. */
export function outlookOAuth2(data: Record<string, unknown>): OAuth2Config {
  const tenant = encodeURIComponent(tenantOf(data));
  return {
    authUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
    tokenUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
    scopes: GRAPH_SCOPE,
    authQuery: { response_mode: "query", prompt: "consent" },
    authentication: "body",
    pkce: true,
  };
}

/** Fields that only the server writes, after the user connects the account. */
const OAUTH2_TOKEN_FIELDS = [
  "accessToken",
  "refreshToken",
  "expiresAt",
  "tokenType",
  "grantedScope",
] as const;

/** Gets a token, then reads the signed-in user. A 401 or a 403 throws with the text of Graph. */
async function check(credential: ResolvedCredential): Promise<void> {
  const options = { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS };
  const token = await graphToken(credential, options);
  await callGraph(
    token,
    {
      method: "GET",
      path: "/v1.0/me",
      query: { $select: "id,displayName,mail,userPrincipalName" },
      action: "check the credential",
    },
    options,
  );
}

export const outlookOAuth2Credential: CredentialTypeDefinition = {
  type: OUTLOOK_OAUTH2_CREDENTIAL,
  label: "Microsoft Outlook OAuth2",
  fields: z.object({
    tenant: z.string().min(1).default("common").meta({
      title: "Tenant",
      description: "The Microsoft tenant ID or domain. Use common for most accounts",
      placeholder: "common",
    }),
    clientId: z
      .string()
      .min(1)
      .meta({ title: "Client ID", placeholder: "Application (client) ID" }),
    clientSecret: z
      .string()
      .min(1)
      .meta({ title: "Client Secret", placeholder: "Client secret value" }),
    accessToken: z.string().min(1).optional(),
    refreshToken: z.string().min(1).optional(),
    /** ISO 8601 time. */
    expiresAt: z.iso.datetime().optional(),
    tokenType: z.string().min(1).optional(),
    grantedScope: z.string().optional(),
  }),
  secretFields: ["clientSecret", "accessToken", "refreshToken"],
  serverFields: [...OAUTH2_TOKEN_FIELDS],
  oauth2: outlookOAuth2,
  icon: "Mail01Icon",
  iconUrl: OUTLOOK_ICON,
  test: check,
};
