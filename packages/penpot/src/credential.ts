// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callPenpot, PENPOT_CREDENTIAL, penpotAccess } from "./api";
import { PENPOT_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const penpotCredential: CredentialTypeDefinition = {
  type: PENPOT_CREDENTIAL,
  label: "Penpot API",
  fields: z.object({
    /** Base URL of the Penpot instance, for example `https://design.penpot.app`. */
    baseUrl: z.string().min(1).default("https://design.penpot.app").meta({
      title: "Base URL",
      description: "Penpot instance URL, for example https://design.penpot.app",
      placeholder: "https://design.penpot.app",
    }),
    /** Personal access token from Penpot. */
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description: "A Penpot personal access token",
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: PENPOT_ICON,
  async test(credential) {
    const access = penpotAccess(credential);
    await callPenpot(
      access,
      "get-profile",
      {},
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
