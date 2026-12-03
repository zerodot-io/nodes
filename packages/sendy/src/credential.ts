// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callSendy, SENDY_CREDENTIAL, sendyAccess } from "./api";
import { SENDY_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const sendyCredential: CredentialTypeDefinition = {
  type: SENDY_CREDENTIAL,
  label: "Sendy API",
  fields: z.object({
    /** The base URL of your Sendy installation, for example `https://sendy.example.com`. */
    baseUrl: z.string().min(1).meta({
      title: "Base URL",
      description: "The base URL of your Sendy installation, for example https://sendy.example.com",
    }),
    /** API key from your Sendy Settings page. */
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "API key from your Sendy Settings page",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: SENDY_ICON,
  async test(credential) {
    const access = sendyAccess(credential);
    await callSendy(
      access,
      {
        path: "/api/brands/get-brands.php",
        body: {},
        apiKey: true,
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
