// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callImmich, IMMICH_CREDENTIAL, immichAccess } from "./api";
import { IMMICH_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const immichCredential: CredentialTypeDefinition = {
  type: IMMICH_CREDENTIAL,
  label: "Immich API key",
  fields: z.object({
    baseUrl: z.string().min(1).meta({
      title: "Instance URL",
      description: "Your Immich server URL, e.g. https://photos.example.com",
    }),
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "API key from Immich Account Settings > API Keys",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: IMMICH_ICON,
  async test(credential) {
    const access = immichAccess(credential);
    await callImmich(
      access,
      {
        method: "GET",
        path: "/api/users/me",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
