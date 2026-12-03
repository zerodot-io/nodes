// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { BITLY_CREDENTIAL, bitlyAccess, callBitly } from "./api";
import { BITLY_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const bitlyCredential: CredentialTypeDefinition = {
  type: BITLY_CREDENTIAL,
  label: "Bitly access token",
  fields: z.object({
    /** Access token from Bitly developer settings. */
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description: "Access token from Bitly Settings > Developer settings > API",
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: BITLY_ICON,
  async test(credential) {
    const access = bitlyAccess(credential);
    await callBitly(
      access,
      {
        method: "GET",
        path: "/v4/user",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
