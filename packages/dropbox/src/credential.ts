// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import { DROPBOX_OAUTH2_CREDENTIAL, DROPBOX_SCOPE, dropboxToken, rpc } from "./api";
import { DROPBOX_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

/** Dropbox sign-in. `token_access_type=offline` gives a refresh token. */
export const DROPBOX_OAUTH2: OAuth2Config = {
  authUrl: "https://www.dropbox.com/oauth2/authorize",
  tokenUrl: "https://api.dropboxapi.com/oauth2/token",
  scopes: DROPBOX_SCOPE,
  authQuery: { token_access_type: "offline" },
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

/** Gets the account. A 401 or a 403 throws with the text from Dropbox. */
async function check(credential: ResolvedCredential): Promise<void> {
  const options = { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS };
  const token = dropboxToken(credential);
  await rpc(token, "/users/get_current_account", null, "check the credential", options);
}

export const dropboxOAuth2Credential: CredentialTypeDefinition = {
  type: DROPBOX_OAUTH2_CREDENTIAL,
  label: "Dropbox OAuth2",
  fields: z.object({
    clientId: z.string().min(1).meta({ placeholder: "App key" }),
    clientSecret: z.string().min(1).meta({ placeholder: "App secret" }),
    accessToken: z.string().min(1).optional(),
    refreshToken: z.string().min(1).optional(),
    /** ISO 8601 time. */
    expiresAt: z.iso.datetime().optional(),
    tokenType: z.string().min(1).optional(),
    grantedScope: z.string().optional(),
  }),
  secretFields: ["clientSecret", "accessToken", "refreshToken"],
  serverFields: [...OAUTH2_TOKEN_FIELDS],
  oauth2: DROPBOX_OAUTH2,
  icon: "CloudIcon",
  iconUrl: DROPBOX_ICON,
  test: check,
};
