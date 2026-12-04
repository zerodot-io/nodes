// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callGrafana, GRAFANA_CREDENTIAL, grafanaAccess } from "./api";
import { GRAFANA_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const grafanaCredential: CredentialTypeDefinition = {
  type: GRAFANA_CREDENTIAL,
  label: "Grafana API",
  fields: z.object({
    /** Base URL of the Grafana instance, for example `https://grafana.example.com`. */
    baseUrl: z.string().min(1).meta({
      title: "Base URL",
      description: "Grafana base URL, for example https://grafana.example.com",
      placeholder: "https://grafana.example.com",
    }),
    /** Service account token from Grafana. */
    apiToken: z.string().min(1).meta({
      title: "API Token",
      description: "A Grafana service account token",
    }),
    /** Optional organization ID sent as X-Grafana-Org-Id. */
    orgId: z.string().optional().meta({
      title: "Organization ID",
      description: "Optional Grafana organization ID sent as X-Grafana-Org-Id",
    }),
  }),
  secretFields: ["apiToken"],
  icon: "Key01Icon",
  iconUrl: GRAFANA_ICON,
  async test(credential) {
    const access = grafanaAccess(credential);
    await callGrafana(
      access,
      { method: "GET", path: "/api/user" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
