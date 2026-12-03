// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callYourls, YOURLS_CREDENTIAL, yourlsAccess } from "./api";
import { YOURLS_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const yourlsCredential: CredentialTypeDefinition = {
  type: YOURLS_CREDENTIAL,
  label: "YOURLS API",
  fields: z.object({
    /** The base URL of your YOURLS instance, for example https://sho.rt. */
    baseUrl: z.string().min(1).meta({
      title: "Base URL",
      description: "The base URL of your YOURLS instance, for example https://sho.rt",
    }),
    /** API signature token from your YOURLS admin Tools page. */
    signature: z.string().min(1).meta({
      title: "Signature",
      description: "API signature token from your YOURLS admin Tools page",
    }),
  }),
  secretFields: ["signature"],
  icon: "Key01Icon",
  iconUrl: YOURLS_ICON,
  async test(credential) {
    const access = yourlsAccess(credential);
    await callYourls(
      access,
      { action: "db-stats" },
      {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        timeoutMs: TIMEOUT_MS,
      },
    );
  },
};
