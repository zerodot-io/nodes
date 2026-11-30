// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callPlausible, DEFAULT_BASE_URL, PLAUSIBLE_CREDENTIAL, plausibleAccess } from "./api";
import { PLAUSIBLE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const plausibleCredential: CredentialTypeDefinition = {
  type: PLAUSIBLE_CREDENTIAL,
  label: "Plausible API key",
  fields: z.object({
    /** From Settings > API Keys in Plausible. Plausible shows it only once. */
    apiKey: z.string().min(1).meta({ title: "API Key" }),
    /** Change it only for a self-hosted Plausible. */
    baseUrl: z.string().default(DEFAULT_BASE_URL).meta({
      title: "Base URL",
      placeholder: DEFAULT_BASE_URL,
      description: "The address of your Plausible. Use the default for Plausible Cloud",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: PLAUSIBLE_ICON,
  async test(credential) {
    const access = plausibleAccess(credential);
    // The list of sites works with a Stats API key and with a Sites API key.
    await callPlausible(
      access,
      { method: "GET", path: "/api/v1/sites", query: { limit: 1 } },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
