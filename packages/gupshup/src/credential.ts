// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callGupshup, GUPSHUP_API, GUPSHUP_CREDENTIAL, gupshupAccess } from "./api";
import { GUPSHUP_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const gupshupCredential: CredentialTypeDefinition = {
  type: GUPSHUP_CREDENTIAL,
  label: "Gupshup API",
  fields: z.object({
    /** Gupshup API key. */
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "Your Gupshup API key",
      placeholder: "API key",
    }),
    /** Gupshup app name, used as src.name when sending messages. */
    appName: z.string().optional().meta({
      title: "App Name",
      description: "The Gupshup app name (src.name)",
    }),
    /** Default sender phone number. */
    sourcePhone: z.string().optional().meta({
      title: "Source Phone",
      description: "Default sender phone number",
    }),
    /** Gupshup app ID, used for template operations. */
    appId: z.string().optional().meta({
      title: "App ID",
      description: "The Gupshup app ID, required for listing templates",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "BubbleChatIcon",
  iconUrl: GUPSHUP_ICON,
  async test(credential) {
    const access = gupshupAccess(credential);
    if (!access.appId) return;
    await callGupshup(
      access,
      {
        method: "GET",
        url: `${GUPSHUP_API}/wa/app/${encodeURIComponent(access.appId)}/template`,
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
