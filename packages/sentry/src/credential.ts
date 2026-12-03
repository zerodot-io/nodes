// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callSentry, SENTRY_TOKEN_CREDENTIAL, sentryAccess } from "./api";
import { SENTRY_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const sentryCredential: CredentialTypeDefinition = {
  type: SENTRY_TOKEN_CREDENTIAL,
  label: "Sentry auth token",
  fields: z.object({
    authToken: z.string().min(1).meta({
      title: "Auth Token",
      description: "A Sentry auth token with the required scopes",
    }),
    server: z.string().default("https://sentry.io").meta({
      title: "Server",
      description: "Sentry base URL. Use the default for sentry.io",
      placeholder: "https://sentry.io",
    }),
  }),
  secretFields: ["authToken"],
  icon: "Key01Icon",
  iconUrl: SENTRY_ICON,
  async test(credential) {
    const access = sentryAccess(credential);
    await callSentry(
      access,
      { method: "GET", path: "/api/0/organizations/", query: { per_page: 1 } },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
