// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { CONVERTKIT_CREDENTIAL, callConvertkit, convertkitAccess } from "./api";
import { CONVERTKIT_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const convertkitCredential: CredentialTypeDefinition = {
  type: CONVERTKIT_CREDENTIAL,
  label: "ConvertKit API key",
  fields: z.object({
    /** From Kit: Settings, Developer, V4 API key. */
    apiKey: z.string().min(1).meta({ placeholder: "Your Kit V4 API key" }),
  }),
  secretFields: ["apiKey"],
  icon: "Mail01Icon",
  iconUrl: CONVERTKIT_ICON,
  async test(credential) {
    const access = convertkitAccess(credential);
    await callConvertkit(
      access,
      { method: "GET", path: "/v4/account" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
