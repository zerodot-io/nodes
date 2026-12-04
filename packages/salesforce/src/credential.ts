// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  callSalesforce,
  DEFAULT_API_VERSION,
  resolveInstanceUrl,
  SALESFORCE_OAUTH2_CREDENTIAL,
  salesforceToken,
} from "./api";
import { SALESFORCE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

const ENVIRONMENTS = ["production", "sandbox"] as const;

/** Fields that only the server writes, after the user connects the account. */
const OAUTH2_TOKEN_FIELDS = [
  "accessToken",
  "refreshToken",
  "expiresAt",
  "tokenType",
  "grantedScope",
] as const;

/** Salesforce OAuth2 endpoints depend on the environment. */
export function salesforceOAuth2(data: Record<string, unknown>): OAuth2Config {
  const host = data.environment === "sandbox" ? "test.salesforce.com" : "login.salesforce.com";
  const base = `https://${host}/services/oauth2`;
  return {
    authUrl: `${base}/authorize`,
    tokenUrl: `${base}/token`,
    scopes: ["api", "refresh_token"],
    authentication: "body",
    pkce: true,
  };
}

/** A small authenticated call. A missing instance URL or bad token fails clearly. */
async function check(credential: ResolvedCredential): Promise<void> {
  const options = { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS };
  const access = {
    token: await salesforceToken(credential, options),
    instanceUrl: resolveInstanceUrl(credential),
    apiVersion: DEFAULT_API_VERSION,
  };
  await callSalesforce(
    access,
    {
      method: "GET",
      path: `/services/data/v${DEFAULT_API_VERSION}/limits`,
      action: "check the credential",
    },
    options,
  );
}

export const salesforceOAuth2Credential: CredentialTypeDefinition = {
  type: SALESFORCE_OAUTH2_CREDENTIAL,
  label: "Salesforce OAuth2",
  fields: z.object({
    clientId: z.string().min(1).meta({ title: "Client ID" }),
    clientSecret: z.string().min(1).meta({ title: "Client Secret" }),
    environment: z
      .enum(ENVIRONMENTS)
      .default("production")
      .meta({
        title: "Environment",
        labels: { production: "Production", sandbox: "Sandbox" },
        hints: {
          production: "Use login.salesforce.com",
          sandbox: "Use test.salesforce.com",
        },
      }),
    instanceUrl: z.string().optional().meta({
      title: "Instance URL",
      description:
        "Your Salesforce instance URL, for example https://mydomain.my.salesforce.com. Required for every call",
      placeholder: "https://mydomain.my.salesforce.com",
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
  oauth2: salesforceOAuth2,
  icon: "CloudIcon",
  iconUrl: SALESFORCE_ICON,
  test: check,
};
