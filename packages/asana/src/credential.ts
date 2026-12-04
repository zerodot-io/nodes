// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import { ASANA_OAUTH2_CREDENTIAL, ASANA_PAT_CREDENTIAL, asanaToken, callAsana } from "./api";
import { ASANA_ICON } from "./icon";

const TIMEOUT_MS = 10_000;
const DEFAULT_SCOPES = [
  "tasks:read",
  "tasks:write",
  "projects:read",
  "projects:write",
  "workspaces:read",
  "users:read",
];

/** Fields that only the server writes, after the user connects the account. */
const OAUTH2_TOKEN_FIELDS = [
  "accessToken",
  "refreshToken",
  "expiresAt",
  "tokenType",
  "grantedScope",
] as const;

/** Token fields. The user cannot set them. */
const oauth2TokenShape = {
  accessToken: z.string().min(1).optional(),
  refreshToken: z.string().min(1).optional(),
  /** ISO 8601 time. */
  expiresAt: z.iso.datetime().optional(),
  tokenType: z.string().min(1).optional(),
  grantedScope: z.string().optional(),
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

export function asanaOAuth2(data: Record<string, unknown>): OAuth2Config {
  const scope = text(data.scope);
  return {
    authUrl: "https://app.asana.com/-/oauth_authorize",
    tokenUrl: "https://app.asana.com/-/oauth_token",
    scopes: scope ? scope.split(/[\s,]+/).filter(Boolean) : DEFAULT_SCOPES,
    authentication: "body",
    pkce: true,
  };
}

async function check(credential: ResolvedCredential): Promise<void> {
  const access = asanaToken(credential);
  await callAsana(
    access,
    { method: "GET", path: "/users/me", query: { opt_fields: "gid,name" } },
    { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
  );
}

export const asanaPatCredential: CredentialTypeDefinition = {
  type: ASANA_PAT_CREDENTIAL,
  label: "Asana Personal Access Token",
  fields: z.object({
    /** Create a PAT in Asana: My Settings > Apps > Developer apps. */
    apiToken: z.string().min(1).meta({ placeholder: "1/1234567890:abcdef…" }),
  }),
  secretFields: ["apiToken"],
  icon: "Key01Icon",
  iconUrl: ASANA_ICON,
  test: check,
};

export const asanaOAuth2Credential: CredentialTypeDefinition = {
  type: ASANA_OAUTH2_CREDENTIAL,
  label: "Asana OAuth2",
  fields: z.object({
    clientId: z.string().min(1),
    clientSecret: z.string().min(1),
    /** Scopes, separated by commas or spaces. Empty means the default Asana scopes. */
    scope: z.string().optional().meta({
      placeholder: "tasks:read tasks:write projects:read projects:write workspaces:read users:read",
    }),
    ...oauth2TokenShape,
  }),
  secretFields: ["clientSecret", "accessToken", "refreshToken"],
  serverFields: [...OAUTH2_TOKEN_FIELDS],
  oauth2: asanaOAuth2,
  icon: "Key01Icon",
  iconUrl: ASANA_ICON,
  test: check,
};
