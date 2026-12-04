// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callFreshdesk, FRESHDESK_CREDENTIAL, freshdeskAccess } from "./api";
import { FRESHDESK_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const freshdeskCredential: CredentialTypeDefinition = {
  type: FRESHDESK_CREDENTIAL,
  label: "Freshdesk API key",
  fields: z.object({
    domain: z.string().min(1).meta({
      title: "Domain",
      description: "Your Freshdesk domain, for example acme or acme.freshdesk.com",
      placeholder: "acme.freshdesk.com",
    }),
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "Your Freshdesk API key",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: FRESHDESK_ICON,
  async test(credential) {
    const access = freshdeskAccess(credential);
    await callFreshdesk(
      access,
      { method: "GET", path: "/agents/me" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
