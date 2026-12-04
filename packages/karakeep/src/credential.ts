// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callKarakeep, KARAKEEP_CREDENTIAL, karakeepAccess } from "./api";
import { KARAKEEP_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const karakeepCredential: CredentialTypeDefinition = {
  type: KARAKEEP_CREDENTIAL,
  label: "Karakeep API",
  fields: z.object({
    /** Base URL of the Karakeep API, for example `https://karakeep.example.com/api/v1`. */
    baseUrl: z.string().min(1).meta({
      title: "Base URL",
      description: "Karakeep API base URL, for example https://karakeep.example.com/api/v1",
      placeholder: "https://karakeep.example.com/api/v1",
    }),
    /** API key from Karakeep settings. */
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "A Karakeep API key",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: KARAKEEP_ICON,
  async test(credential) {
    const access = karakeepAccess(credential);
    await callKarakeep(
      access,
      { method: "GET", path: "/users/me" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
