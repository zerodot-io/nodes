// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { BITWARDEN_CREDENTIAL, bitwardenAccess, fetchToken } from "./api";
import { BITWARDEN_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const bitwardenCredential: CredentialTypeDefinition = {
  type: BITWARDEN_CREDENTIAL,
  label: "Bitwarden OAuth2 client credentials",
  fields: z.object({
    /** Organization API client ID from Bitwarden Admin Console. */
    clientId: z.string().min(1).meta({
      title: "Client ID",
      description: "Organization API client ID from Bitwarden Admin Console",
    }),
    /** Organization API client secret from Bitwarden Admin Console. */
    clientSecret: z.string().min(1).meta({
      title: "Client Secret",
      description: "Organization API client secret from Bitwarden Admin Console",
    }),
    /** Optional API base URL for self-hosted or EU cloud instances. */
    apiBaseUrl: z
      .string()
      .optional()
      .meta({
        title: "API Base URL",
        description: "Optional. Defaults to https://api.bitwarden.com",
      }),
    /** Optional identity base URL for self-hosted or EU cloud instances. */
    identityBaseUrl: z
      .string()
      .optional()
      .meta({
        title: "Identity Base URL",
        description: "Optional. Defaults to https://identity.bitwarden.com",
      }),
  }),
  secretFields: ["clientSecret"],
  icon: "Key01Icon",
  iconUrl: BITWARDEN_ICON,
  async test(credential) {
    const access = bitwardenAccess(credential);
    await fetchToken(access, { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS });
  },
};
