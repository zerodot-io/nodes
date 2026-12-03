// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callStrava, STRAVA_CREDENTIAL, stravaAccess } from "./api";
import { STRAVA_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const stravaCredential: CredentialTypeDefinition = {
  type: STRAVA_CREDENTIAL,
  label: "Strava access token",
  fields: z.object({
    /** Strava OAuth 2.0 access token. */
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description: "Strava OAuth 2.0 access token.",
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: STRAVA_ICON,
  async test(credential) {
    const access = stravaAccess(credential);
    await callStrava(
      access,
      {
        method: "GET",
        path: "/athlete",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
