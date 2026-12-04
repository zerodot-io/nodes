// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callPushover, PUSHOVER_CREDENTIAL, pushoverAccess } from "./api";
import { PUSHOVER_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const pushoverCredential: CredentialTypeDefinition = {
  type: PUSHOVER_CREDENTIAL,
  label: "Pushover API",
  fields: z.object({
    apiToken: z.string().min(1).meta({
      title: "API Token",
      description: "Your Pushover application API token",
    }),
    userKey: z.string().min(1).meta({
      title: "User Key",
      description: "Your Pushover user or group key",
    }),
  }),
  secretFields: ["apiToken", "userKey"],
  icon: "Notification03Icon",
  iconUrl: PUSHOVER_ICON,
  async test(credential) {
    const access = pushoverAccess(credential);
    await callPushover(
      access,
      {
        method: "POST",
        path: "/users/validate.json",
        body: {
          token: access.apiToken,
          user: access.userKey,
        },
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
