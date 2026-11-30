// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callPosthog, POSTHOG_CREDENTIAL, posthogAccess } from "./api";
import { POSTHOG_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const posthogCredential: CredentialTypeDefinition = {
  type: POSTHOG_CREDENTIAL,
  label: "PostHog API",
  fields: z.object({
    region: z
      .enum(["us", "eu", "custom"])
      .default("us")
      .meta({
        title: "Region",
        labels: { us: "US Cloud", eu: "EU Cloud", custom: "Custom Host (Self-Hosted)" },
        hints: {
          us: "https://us.posthog.com",
          eu: "https://eu.posthog.com",
          custom: "The address of your own PostHog",
        },
      }),
    /** The address of a self-hosted PostHog. */
    host: z.string().optional().meta({
      title: "Host",
      placeholder: "https://posthog.example.com",
      description: "Only for Custom Host. The address of your PostHog, without a path",
    }),
    /** From Account settings, Personal API keys. It is for the private REST API. */
    personalApiKey: z.string().min(1).meta({ title: "Personal API Key", placeholder: "phx_…" }),
    /** From Project settings. The number in the address of the project. */
    projectId: z.string().min(1).meta({ title: "Project ID", placeholder: "12345" }),
    /** From Project settings. Only the public endpoints (capture, batch, flags) need it. */
    projectApiKey: z.string().optional().meta({
      title: "Project API Key",
      placeholder: "phc_…",
      description: "Only to capture events and to evaluate feature flags",
    }),
  }),
  secretFields: ["personalApiKey", "projectApiKey"],
  icon: "ChartLineData01Icon",
  iconUrl: POSTHOG_ICON,
  async test(credential) {
    const access = posthogAccess(credential);
    await callPosthog(
      access,
      { method: "GET", api: "app", path: `/api/projects/${encodeURIComponent(access.projectId)}/` },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
