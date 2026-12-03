// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callUK, UK_CREDENTIAL, ukAccess } from "./api";
import { UK_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const ukCredential: CredentialTypeDefinition = {
  type: UK_CREDENTIAL,
  label: "Uptime Kuma server",
  fields: z.object({
    /** The base URL of your Uptime Kuma instance. */
    baseUrl: z.string().min(1).meta({
      title: "Instance URL",
      description: "Your Uptime Kuma URL, e.g. https://status.example.com",
    }),
  }),
  secretFields: [],
  icon: "Server01Icon",
  iconUrl: UK_ICON,
  async test(credential) {
    const access = ukAccess(credential);
    // This public endpoint works without authentication.
    await callUK(
      access,
      {
        method: "GET",
        path: "/api/entry-page",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
