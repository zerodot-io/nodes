// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callPlane, DEFAULT_BASE_URL, PLANE_CREDENTIAL, planeAccess } from "./api";
import { PLANE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const planeCredential: CredentialTypeDefinition = {
  type: PLANE_CREDENTIAL,
  label: "Plane API key",
  fields: z.object({
    /** Personal access token from Plane Profile Settings. */
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "Personal access token from Plane Profile Settings",
    }),
    /** Change it only for a self-hosted Plane instance. */
    baseUrl: z.string().default(DEFAULT_BASE_URL).meta({
      title: "Base URL",
      placeholder: DEFAULT_BASE_URL,
      description: "The address of your Plane instance. Use the default for Plane Cloud",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: PLANE_ICON,
  async test(credential) {
    const access = planeAccess(credential);
    await callPlane(
      access,
      {
        method: "GET",
        path: "/api/v2/users/me/",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
