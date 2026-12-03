// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callCloudflare, CLOUDFLARE_CREDENTIAL, cloudflareAccess } from "./api";
import { CLOUDFLARE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const cloudflareCredential: CredentialTypeDefinition = {
  type: CLOUDFLARE_CREDENTIAL,
  label: "Cloudflare API token",
  fields: z.object({
    /** API token from the Cloudflare dashboard. */
    apiToken: z.string().min(1).meta({
      title: "API Token",
      description: "An API token from the Cloudflare dashboard with the permissions you need",
    }),
  }),
  secretFields: ["apiToken"],
  icon: "Key01Icon",
  iconUrl: CLOUDFLARE_ICON,
  async test(credential) {
    const access = cloudflareAccess(credential);
    await callCloudflare(
      access,
      { method: "GET", path: "/user/tokens/verify" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
