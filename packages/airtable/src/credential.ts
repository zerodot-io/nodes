// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { AIRTABLE_CREDENTIAL, airtableAccess, callAirtable } from "./api";
import { AIRTABLE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const airtableCredential: CredentialTypeDefinition = {
  type: AIRTABLE_CREDENTIAL,
  label: "Airtable Personal Access Token",
  fields: z.object({
    /** Personal access token from Airtable developer settings. */
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description: "Personal access token from Airtable Builder Hub",
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: AIRTABLE_ICON,
  async test(credential) {
    const access = airtableAccess(credential);
    await callAirtable(
      access,
      {
        method: "GET",
        path: "/meta/whoami",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
