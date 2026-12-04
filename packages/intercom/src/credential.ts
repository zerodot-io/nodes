// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callIntercom, INTERCOM_CREDENTIAL, intercomAccess, REGIONS } from "./api";
import { INTERCOM_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const intercomCredential: CredentialTypeDefinition = {
  type: INTERCOM_CREDENTIAL,
  label: "Intercom API",
  fields: z.object({
    /** Access token from Intercom developer settings. */
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description: "Intercom access token",
    }),
    /** Intercom region/workspace data center. */
    region: z
      .enum(REGIONS)
      .default("us")
      .meta({
        title: "Region",
        description: "Intercom workspace region",
        labels: {
          us: "US",
          eu: "EU",
          au: "AU",
        },
      }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: INTERCOM_ICON,
  async test(credential) {
    const access = intercomAccess(credential);
    await callIntercom(
      access,
      { method: "GET", path: "/me" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
