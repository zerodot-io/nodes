// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callFirecrawl, FIRECRAWL_BASE_URL, FIRECRAWL_CREDENTIAL, firecrawlAccess } from "./api";
import { FIRECRAWL_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const firecrawlCredential: CredentialTypeDefinition = {
  type: FIRECRAWL_CREDENTIAL,
  label: "Firecrawl API",
  fields: z.object({
    /** API key from the Firecrawl dashboard. */
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "API key from Firecrawl. Keys usually start with fc-",
    }),
    baseUrl: z.string().optional().meta({
      title: "Base URL",
      description: "Firecrawl API base URL",
      placeholder: FIRECRAWL_BASE_URL,
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: FIRECRAWL_ICON,
  async test(credential) {
    const access = firecrawlAccess(credential);
    await callFirecrawl(
      access,
      { method: "GET", path: "/v2/team/queue-status" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
