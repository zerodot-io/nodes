// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callTailscale, TAILSCALE_CREDENTIAL, tailscaleAccess } from "./api";
import { TAILSCALE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const tailscaleCredential: CredentialTypeDefinition = {
  type: TAILSCALE_CREDENTIAL,
  label: "Tailscale API key",
  fields: z.object({
    /** API access token from the Tailscale admin console. */
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "API access token from the Tailscale admin console",
    }),
    /** Tailnet name or ID. Use `-` for the default tailnet of the API key. */
    tailnet: z.string().min(1).default("-").meta({
      title: "Tailnet",
      description: "Tailnet name or ID. Use - for the default tailnet of the API key",
      placeholder: "-",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: TAILSCALE_ICON,
  async test(credential) {
    const access = tailscaleAccess(credential);
    await callTailscale(
      access,
      {
        method: "GET",
        path: `/api/v2/tailnet/${encodeURIComponent(access.tailnet)}/devices`,
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
