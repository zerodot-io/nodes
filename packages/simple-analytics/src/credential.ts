// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callSimpleAnalytics, SIMPLE_ANALYTICS_CREDENTIAL, simpleAnalyticsAccess } from "./api";
import { SIMPLE_ANALYTICS_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const simpleAnalyticsCredential: CredentialTypeDefinition = {
  type: SIMPLE_ANALYTICS_CREDENTIAL,
  label: "Simple Analytics API key",
  fields: z.object({
    /** From the account settings of Simple Analytics. */
    apiKey: z.string().min(1).meta({ title: "API Key", placeholder: "sa_api_key_…" }),
    /** From the account settings, after you make a key. The Admin API needs it. */
    userId: z.string().min(1).meta({ title: "User ID", placeholder: "sa_user_id_…" }),
  }),
  secretFields: ["apiKey"],
  icon: "ChartHistogramIcon",
  iconUrl: SIMPLE_ANALYTICS_ICON,
  async test(credential) {
    const access = simpleAnalyticsAccess(credential);
    // The list of websites needs both the API key and the user ID.
    await callSimpleAnalytics(
      access,
      { method: "GET", path: "/api/websites", admin: true },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
