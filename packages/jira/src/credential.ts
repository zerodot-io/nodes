// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import { callJira, JIRA_API_TOKEN_CREDENTIAL, JIRA_OAUTH2_CREDENTIAL, jiraAccess } from "./api";
import { JIRA_ICON } from "./icon";

const TIMEOUT_MS = 10_000;
const DEFAULT_SCOPES = ["read:jira-work", "write:jira-work", "read:jira-user", "offline_access"];

/** Fields that only the server writes, after the user connects the account. */
const OAUTH2_TOKEN_FIELDS = [
  "accessToken",
  "refreshToken",
  "expiresAt",
  "tokenType",
  "grantedScope",
] as const;

/** Token fields for OAuth2. The user cannot set them. */
const oauth2TokenShape = {
  accessToken: z.string().min(1).optional(),
  refreshToken: z.string().min(1).optional(),
  /** ISO 8601 time. */
  expiresAt: z.iso.datetime().optional(),
  tokenType: z.string().min(1).optional(),
  grantedScope: z.string().optional(),
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** Jira Cloud OAuth2 (3LO) sign-in. */
export function jiraOAuth2(data: Record<string, unknown>): OAuth2Config | null {
  const scope = text(data.scope);
  return {
    authUrl: "https://auth.atlassian.com/authorize?audience=api.atlassian.com&prompt=consent",
    tokenUrl: "https://auth.atlassian.com/oauth/token",
    scopes: scope ? scope.split(/[\s,]+/).filter(Boolean) : DEFAULT_SCOPES,
    authentication: "body",
    pkce: true,
  };
}

async function check(credential: ResolvedCredential): Promise<void> {
  const access = jiraAccess(credential);
  await callJira(
    access,
    { method: "GET", path: "/myself" },
    { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
  );
}

export const jiraApiTokenCredential: CredentialTypeDefinition = {
  type: JIRA_API_TOKEN_CREDENTIAL,
  label: "Jira API token",
  fields: z.object({
    email: z.string().min(1).meta({ placeholder: "you@example.com" }),
    apiToken: z.string().min(1).meta({ placeholder: "ATATT..." }),
    /** The Jira site host, for example `acme.atlassian.net` or `acme`. */
    domain: z.string().min(1).meta({ placeholder: "acme.atlassian.net" }),
  }),
  secretFields: ["apiToken"],
  icon: "Key01Icon",
  iconUrl: JIRA_ICON,
  test: check,
};

export const jiraOAuth2Credential: CredentialTypeDefinition = {
  type: JIRA_OAUTH2_CREDENTIAL,
  label: "Jira OAuth2",
  fields: z.object({
    clientId: z.string().min(1),
    clientSecret: z.string().min(1),
    /** The Jira cloud ID for the site. Required to call the Jira Cloud API. */
    cloudId: z.string().min(1).meta({ placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" }),
    /** Optional Jira site URL, for reference. */
    siteUrl: z.url().optional().meta({ placeholder: "https://acme.atlassian.net" }),
    /** Scopes, separated by spaces. Empty means the default Jira scopes. */
    scope: z
      .string()
      .optional()
      .meta({ placeholder: "read:jira-work write:jira-work read:jira-user offline_access" }),
    ...oauth2TokenShape,
  }),
  secretFields: ["clientSecret", "accessToken", "refreshToken"],
  serverFields: [...OAUTH2_TOKEN_FIELDS],
  oauth2: jiraOAuth2,
  icon: "Key01Icon",
  iconUrl: JIRA_ICON,
  test: check,
};
