// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callNtfy, DEFAULT_SERVER, NTFY_CREDENTIAL, ntfyAccess } from "./api";
import { NTFY_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const ntfyCredential: CredentialTypeDefinition = {
  type: NTFY_CREDENTIAL,
  label: "ntfy server",
  fields: z.object({
    /** The ntfy server URL. */
    serverUrl: z.string().min(1).default(DEFAULT_SERVER).meta({
      title: "Server URL",
      description: "The ntfy server URL. Use https://ntfy.sh for the public server",
    }),
    /** Optional access token for protected topics or servers. */
    accessToken: z.string().optional().meta({
      title: "Access Token",
      description: "Optional access token for protected topics or servers",
      secret: true,
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: NTFY_ICON,
  async test(credential) {
    const access = ntfyAccess(credential);
    await callNtfy(
      access,
      {
        method: "GET",
        path: "/v1/health",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
