// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callPipedrive, PIPEDRIVE_CREDENTIAL, pipedriveAccess } from "./api";
import { PIPEDRIVE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const pipedriveCredential: CredentialTypeDefinition = {
  type: PIPEDRIVE_CREDENTIAL,
  label: "Pipedrive API Token",
  fields: z.object({
    /** API token from Pipedrive personal settings. */
    apiToken: z.string().min(1).meta({
      title: "API Token",
      description: "API token from Pipedrive Settings > Personal preferences > API",
    }),
    /** Company domain, for example "acme" or "acme.pipedrive.com". */
    companyDomain: z.string().optional().meta({
      title: "Company Domain",
      description:
        'Your Pipedrive company domain, for example "acme" or "acme.pipedrive.com". Defaults to api.pipedrive.com',
    }),
  }),
  secretFields: ["apiToken"],
  icon: "Key01Icon",
  iconUrl: PIPEDRIVE_ICON,
  async test(credential) {
    const access = pipedriveAccess(credential);
    await callPipedrive(
      access,
      { method: "GET", path: "/api/v1/users/me" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
