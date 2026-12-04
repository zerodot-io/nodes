// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { ACTIVECAMPAIGN_CREDENTIAL, activecampaignAccess, callActiveCampaign } from "./api";
import { ACTIVECAMPAIGN_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const activecampaignCredential: CredentialTypeDefinition = {
  type: ACTIVECAMPAIGN_CREDENTIAL,
  label: "ActiveCampaign API",
  fields: z.object({
    apiUrl: z.string().min(1).meta({
      title: "API URL",
      description: "Your ActiveCampaign API URL, for example https://youraccount.api-us1.com",
      placeholder: "https://youraccount.api-us1.com",
    }),
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "API key from ActiveCampaign Settings > Developer",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: ACTIVECAMPAIGN_ICON,
  async test(credential) {
    const access = activecampaignAccess(credential);
    await callActiveCampaign(
      access,
      { method: "GET", path: "/users/me" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
