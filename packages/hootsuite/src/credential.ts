// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import { callHootsuite, HOOTSUITE_CREDENTIAL, hootsuiteAccess } from "./api";
import { HOOTSUITE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;
/** `offline` gives a refresh token. Add `analytics:read` for analytics access. */
const DEFAULT_SCOPES = ["offline"];

/** Fields that only the server writes, after the user connects the account. */
const OAUTH2_TOKEN_FIELDS = [
  "accessToken",
  "refreshToken",
  "expiresAt",
  "tokenType",
  "grantedScope",
] as const;

/** Text fields for the token. The user cannot set them. */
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

export function hootsuiteOAuth2(data: Record<string, unknown>): OAuth2Config {
  const scope = text(data.scope);
  return {
    authUrl: "https://platform.hootsuite.com/oauth2/auth",
    tokenUrl: "https://platform.hootsuite.com/oauth2/token",
    scopes: scope ? scope.split(/[\s,]+/).filter(Boolean) : DEFAULT_SCOPES,
    // The token endpoint needs the client ID and secret in HTTP Basic authentication.
    authentication: "header",
  };
}

async function check(credential: ResolvedCredential): Promise<void> {
  await callHootsuite(
    hootsuiteAccess(credential),
    { method: "GET", path: "/v1/me" },
    { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
  );
}

export const hootsuiteOAuth2Credential: CredentialTypeDefinition = {
  type: HOOTSUITE_CREDENTIAL,
  label: "Hootsuite OAuth2",
  fields: z.object({
    /** From your Hootsuite developer app (partner access). */
    clientId: z.string().min(1),
    clientSecret: z.string().min(1),
    /** Scopes, separated by commas or spaces. Empty means `offline`. */
    scope: z.string().optional().meta({ placeholder: "offline" }),
    ...oauth2TokenShape,
  }),
  secretFields: ["clientSecret", "accessToken", "refreshToken"],
  serverFields: [...OAUTH2_TOKEN_FIELDS],
  oauth2: hootsuiteOAuth2,
  icon: "Key01Icon",
  iconUrl: HOOTSUITE_ICON,
  test: check,
};
