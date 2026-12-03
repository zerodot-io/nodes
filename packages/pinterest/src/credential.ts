// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callPinterest, PINTEREST_CREDENTIAL, pinterestAccess } from "./api";
import { PINTEREST_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const pinterestCredential: CredentialTypeDefinition = {
  type: PINTEREST_CREDENTIAL,
  label: "Pinterest access token",
  fields: z.object({
    /** Pinterest API v5 OAuth 2.0 access token. */
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description: "Pinterest API v5 OAuth 2.0 access token.",
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: PINTEREST_ICON,
  async test(credential) {
    const access = pinterestAccess(credential);
    await callPinterest(
      access,
      {
        method: "GET",
        path: "/user_account",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
