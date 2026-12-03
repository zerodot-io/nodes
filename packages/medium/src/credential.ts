// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callMedium, MEDIUM_CREDENTIAL, mediumAccess } from "./api";
import { MEDIUM_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const mediumCredential: CredentialTypeDefinition = {
  type: MEDIUM_CREDENTIAL,
  label: "Medium integration token",
  fields: z.object({
    /** Integration token from Medium account settings. */
    accessToken: z.string().min(1).meta({
      title: "Integration Token",
      description: "Integration token from your Medium account settings",
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: MEDIUM_ICON,
  async test(credential) {
    const access = mediumAccess(credential);
    await callMedium(
      access,
      {
        method: "GET",
        path: "/v1/me",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
