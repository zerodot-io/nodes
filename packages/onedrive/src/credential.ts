// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import { callGraph, GRAPH_SCOPE, graphToken, ONEDRIVE_OAUTH2_CREDENTIAL } from "./api";
import { ONEDRIVE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

/** Microsoft sign-in. `offline_access` gives a refresh token. */
export const MICROSOFT_OAUTH2: OAuth2Config = {
  authUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
  tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
  scopes: GRAPH_SCOPE,
  authQuery: { response_mode: "query", prompt: "consent" },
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

/** Gets a token, then asks Graph who the drive belongs to. A 401 or a 403 throws with the text of Graph. */
async function check(credential: ResolvedCredential): Promise<void> {
  const options = { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS };
  const token = await graphToken(credential, options);
  await callGraph(
    token,
    {
      method: "GET",
      path: "/me/drive",
      query: { $select: "id,driveType,owner" },
      action: "check the credential",
    },
    options,
  );
}

export const onedriveOAuth2Credential: CredentialTypeDefinition = {
  type: ONEDRIVE_OAUTH2_CREDENTIAL,
  label: "OneDrive OAuth2",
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
  oauth2: MICROSOFT_OAUTH2,
  icon: "CloudIcon",
  iconUrl: ONEDRIVE_ICON,
  test: check,
};
