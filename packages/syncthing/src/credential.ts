// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callSyncthing, SYNCTHING_CREDENTIAL, syncthingAccess } from "./api";
import { SYNCTHING_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const syncthingCredential: CredentialTypeDefinition = {
  type: SYNCTHING_CREDENTIAL,
  label: "Syncthing API key",
  fields: z.object({
    baseUrl: z.string().min(1).meta({
      title: "Base URL",
      description: "Your Syncthing instance URL, e.g. https://syncthing.example.com",
    }),
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "API key from Syncthing GUI under Actions > Settings > General",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: SYNCTHING_ICON,
  async test(credential) {
    const access = syncthingAccess(credential);
    await callSyncthing(
      access,
      {
        method: "GET",
        path: "/rest/system/status",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
