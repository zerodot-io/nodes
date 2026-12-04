// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import { callGraph, EXCEL_OAUTH2_CREDENTIAL, excelToken } from "./api";
import { EXCEL_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

/** Fields that only the server writes, after the user connects the account. */
const OAUTH2_TOKEN_FIELDS = [
  "accessToken",
  "refreshToken",
  "expiresAt",
  "tokenType",
  "grantedScope",
] as const;

const tenantOf = (data: Record<string, unknown>) => {
  const tenant = data.tenant;
  return typeof tenant === "string" && tenant.trim() !== "" ? tenant.trim() : "common";
};

/** Microsoft identity platform endpoints. The tenant comes from the credential. */
export function microsoftOAuth2(data: Record<string, unknown>): OAuth2Config {
  const tenant = encodeURIComponent(tenantOf(data));
  return {
    authUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
    tokenUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
    scopes: ["offline_access", "Files.ReadWrite"],
    authentication: "body",
    pkce: true,
  };
}

/** Gets a token, then asks for the signed-in user. A 401 or 403 throws. */
async function check(credential: ResolvedCredential): Promise<void> {
  const options = { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS };
  const token = await excelToken(credential, options);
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

export const microsoftExcelOAuth2Credential: CredentialTypeDefinition = {
  type: EXCEL_OAUTH2_CREDENTIAL,
  label: "Microsoft Excel OAuth2",
  fields: z.object({
    tenant: z
      .string()
      .min(1)
      .default("common")
      .meta({ title: "Tenant", description: "Microsoft tenant ID or 'common'" }),
    clientId: z.string().min(1).meta({ title: "Client ID" }),
    clientSecret: z.string().min(1).meta({ title: "Client Secret" }),
    accessToken: z.string().min(1).optional(),
    refreshToken: z.string().min(1).optional(),
    /** ISO 8601 time. */
    expiresAt: z.iso.datetime().optional(),
    tokenType: z.string().min(1).optional(),
    grantedScope: z.string().optional(),
  }),
  secretFields: ["clientSecret", "accessToken", "refreshToken"],
  serverFields: [...OAUTH2_TOKEN_FIELDS],
  oauth2: microsoftOAuth2,
  icon: "Table01Icon",
  iconUrl: EXCEL_ICON,
  test: check,
};
