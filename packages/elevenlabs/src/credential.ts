// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callElevenLabs, ELEVENLABS_BASE, ELEVENLABS_CREDENTIAL, elevenLabsAccess } from "./api";
import { ELEVENLABS_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const elevenLabsCredential: CredentialTypeDefinition = {
  type: ELEVENLABS_CREDENTIAL,
  label: "ElevenLabs API key",
  fields: z.object({
    /** API key from ElevenLabs account settings. */
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "API key from your ElevenLabs account settings",
    }),
    /** API base URL. */
    baseUrl: z.string().url().default(ELEVENLABS_BASE).meta({
      title: "Base URL",
      description: "ElevenLabs API base URL",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: ELEVENLABS_ICON,
  async test(credential) {
    const access = elevenLabsAccess(credential);
    await callElevenLabs(
      access,
      {
        method: "GET",
        path: "/v1/models",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
