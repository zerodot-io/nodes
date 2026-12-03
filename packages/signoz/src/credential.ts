// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callSigNoz, signozAccess, SIGNOZ_CREDENTIAL } from "./api";
import { SIGNOZ_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const signozCredential: CredentialTypeDefinition = {
  type: SIGNOZ_CREDENTIAL,
  label: "SigNoz API key",
  fields: z.object({
    /** Base URL of your SigNoz instance, for example https://example.signoz.cloud. */
    baseUrl: z.string().min(1).meta({
      title: "Base URL",
      description: "Base URL of your SigNoz instance, for example https://example.signoz.cloud",
    }),
    /** API key from SigNoz Settings > Service Accounts. */
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "API key from SigNoz Settings > Service Accounts",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: SIGNOZ_ICON,
  async test(credential) {
    const access = signozAccess(credential);
    await callSigNoz(
      access,
      {
        method: "GET",
        path: "/api/v2/dashboards",
        query: { limit: 1 },
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
