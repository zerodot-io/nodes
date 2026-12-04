// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callMautic, MAUTIC_CREDENTIAL, mauticAccess } from "./api";
import { MAUTIC_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const mauticCredential: CredentialTypeDefinition = {
  type: MAUTIC_CREDENTIAL,
  label: "Mautic basic auth",
  fields: z.object({
    /** The Mautic instance URL, for example `https://mautic.example.com`. */
    baseUrl: z.string().min(1).meta({
      title: "Base URL",
      description: "Your Mautic URL, for example https://mautic.example.com",
    }),
    /** The Mautic username. */
    username: z.string().min(1).meta({
      title: "Username",
      description: "Your Mautic username",
    }),
    /** The Mautic password. */
    password: z.string().min(1).meta({
      title: "Password",
      description: "Your Mautic password",
    }),
  }),
  secretFields: ["password"],
  icon: "Key01Icon",
  iconUrl: MAUTIC_ICON,
  async test(credential) {
    const access = mauticAccess(credential);
    await callMautic(
      access,
      {
        method: "GET",
        path: "/contacts",
        query: { limit: 1 },
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
