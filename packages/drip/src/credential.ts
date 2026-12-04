// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callDrip, DRIP_CREDENTIAL, dripAccess } from "./api";
import { DRIP_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const dripCredential: CredentialTypeDefinition = {
  type: DRIP_CREDENTIAL,
  label: "Drip API token",
  fields: z.object({
    /** From Drip: Settings, User Info, API token. */
    apiKey: z.string().min(1).meta({ placeholder: "Your API token" }),
    /** The Drip account ID. */
    accountId: z.string().min(1).meta({ placeholder: "Your account ID" }),
  }),
  secretFields: ["apiKey"],
  icon: "Mail01Icon",
  iconUrl: DRIP_ICON,
  async test(credential) {
    const access = dripAccess(credential);
    await callDrip(
      access,
      { method: "GET", path: `/v2/accounts/${encodeURIComponent(access.accountId)}` },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
