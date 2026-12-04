// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { BASEROW_CREDENTIAL, baserowAccess, callBaserow } from "./api";
import { BASEROW_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const baserowCredential: CredentialTypeDefinition = {
  type: BASEROW_CREDENTIAL,
  label: "Baserow Database Token",
  fields: z.object({
    /** Base URL of the Baserow API, for example `https://api.baserow.io`. */
    baseUrl: z.string().min(1).default("https://api.baserow.io").meta({
      title: "Base URL",
      description: "The Baserow API URL, for example https://api.baserow.io",
    }),
    /** Baserow database token. */
    token: z.string().min(1).meta({
      title: "Token",
      description: "Baserow database token",
    }),
  }),
  secretFields: ["token"],
  icon: "Key01Icon",
  iconUrl: BASEROW_ICON,
  async test(credential) {
    const access = baserowAccess(credential);
    await callBaserow(
      access,
      { method: "GET", path: "/api/database/tables/all-tables/" },
      {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        timeoutMs: TIMEOUT_MS,
      },
    );
  },
};
