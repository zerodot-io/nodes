// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { CLICKUP_CREDENTIAL, callClickUp, clickupAccess } from "./api";
import { CLICKUP_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const clickupCredential: CredentialTypeDefinition = {
  type: CLICKUP_CREDENTIAL,
  label: "ClickUp API token",
  fields: z.object({
    /** Personal API token or OAuth access token from ClickUp. */
    apiToken: z.string().min(1).meta({
      title: "API Token",
      description: "Personal API token or OAuth access token from ClickUp",
    }),
  }),
  secretFields: ["apiToken"],
  icon: "Key01Icon",
  iconUrl: CLICKUP_ICON,
  async test(credential) {
    const access = clickupAccess(credential);
    await callClickUp(
      access,
      {
        method: "GET",
        path: "/api/v2/user",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
