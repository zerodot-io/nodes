// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callTechnitiumDns, TECHNITIUM_DNS_CREDENTIAL, technitiumDnsAccess } from "./api";
import { TECHNITIUM_DNS_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const technitiumDnsCredential: CredentialTypeDefinition = {
  type: TECHNITIUM_DNS_CREDENTIAL,
  label: "Technitium DNS API token",
  fields: z.object({
    /** Base URL of your Technitium DNS Server, for example http://localhost:5380. */
    serverUrl: z.string().min(1).meta({
      title: "Server URL",
      description: "Base URL of your Technitium DNS Server, for example http://localhost:5380",
    }),
    /** API token from Technitium DNS Server. */
    apiToken: z.string().min(1).meta({
      title: "API Token",
      description: "API token from Technitium DNS Server",
    }),
  }),
  secretFields: ["apiToken"],
  icon: "Key01Icon",
  iconUrl: TECHNITIUM_DNS_ICON,
  async test(credential) {
    const access = technitiumDnsAccess(credential);
    await callTechnitiumDns(
      access,
      {
        method: "GET",
        path: "/api/user/session/get",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
