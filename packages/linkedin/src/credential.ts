// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callLinkedIn, LINKEDIN_CREDENTIAL, linkedinAccess } from "./api";
import { LINKEDIN_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const linkedinCredential: CredentialTypeDefinition = {
  type: LINKEDIN_CREDENTIAL,
  label: "LinkedIn access token",
  fields: z.object({
    /** OAuth 2.0 access token from the LinkedIn Developer Portal. */
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description:
        "LinkedIn OAuth 2.0 access token from the LinkedIn Developer Portal. It needs scopes for posting and reading the authenticated member profile, such as w_member_social, openid, and profile",
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: LINKEDIN_ICON,
  async test(credential) {
    const access = linkedinAccess(credential);
    await callLinkedIn(
      access,
      {
        method: "GET",
        path: "/v2/userinfo",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
