// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  callOcs,
  NEXTCLOUD_API_CREDENTIAL,
  NEXTCLOUD_OAUTH2_CREDENTIAL,
  nextcloudAccess,
  parseServerUrl,
} from "./api";
import { NEXTCLOUD_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

/** Fields that only the server writes, after the user connects Nextcloud. */
const OAUTH2_TOKEN_FIELDS = [
  "accessToken",
  "refreshToken",
  "expiresAt",
  "tokenType",
  "grantedScope",
] as const;

const serverUrl = z.string().min(1).meta({
  title: "Server URL",
  placeholder: "https://cloud.example.com",
  description:
    "The base address of your self-hosted or managed Nextcloud server, starting with http:// or https://",
});

/** Builds the Nextcloud OAuth2 authorize and token URLs from the server URL. */
export function nextcloudOAuth2(data: Record<string, unknown>): OAuth2Config | null {
  let baseUrl: string;
  try {
    baseUrl = parseServerUrl(data.serverUrl);
  } catch {
    return null;
  }
  return {
    authUrl: `${baseUrl}/apps/oauth2/authorize`,
    tokenUrl: `${baseUrl}/apps/oauth2/api/v1/token`,
    scopes: [],
    authentication: "body",
  };
}

/** Verifies the credential by reading the authenticated user profile. */
async function check(credential: ResolvedCredential): Promise<void> {
  const access = nextcloudAccess(credential);
  await callOcs(
    access,
    { method: "GET", path: "/ocs/v1.php/cloud/user", action: "check the credential" },
    { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
  );
}

export const nextcloudApiCredential: CredentialTypeDefinition = {
  type: NEXTCLOUD_API_CREDENTIAL,
  label: "Nextcloud API",
  fields: z.object({
    serverUrl,
    username: z.string().min(1).meta({
      title: "User Name",
      placeholder: "alice",
      description: "Your Nextcloud login name or email",
    }),
    password: z.string().min(1).meta({
      title: "App Password",
      description:
        "Create an app password in Nextcloud Settings > Security > Devices & sessions (recommended)",
    }),
  }),
  secretFields: ["password"],
  icon: "CloudServerIcon",
  iconUrl: NEXTCLOUD_ICON,
  test: check,
};

export const nextcloudOAuth2Credential: CredentialTypeDefinition = {
  type: NEXTCLOUD_OAUTH2_CREDENTIAL,
  label: "Nextcloud OAuth2",
  fields: z.object({
    serverUrl,
    clientId: z.string().min(1).meta({
      title: "Client ID",
      description: "Client identifier from Administration settings > Security > OAuth 2.0 clients",
    }),
    clientSecret: z.string().min(1).meta({
      title: "Client Secret",
      description: "Secret generated alongside the Client ID",
    }),
    accessToken: z.string().min(1).optional(),
    refreshToken: z.string().min(1).optional(),
    /** ISO 8601 time. */
    expiresAt: z.iso.datetime().optional(),
    tokenType: z.string().min(1).optional(),
    grantedScope: z.string().optional(),
  }),
  secretFields: ["clientSecret", "accessToken", "refreshToken"],
  serverFields: [...OAUTH2_TOKEN_FIELDS],
  oauth2: nextcloudOAuth2,
  icon: "CloudServerIcon",
  iconUrl: NEXTCLOUD_ICON,
  test: check,
};
