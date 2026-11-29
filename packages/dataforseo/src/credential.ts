// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callDataForSeo, DATAFORSEO_CREDENTIAL, dataForSeoAccess } from "./api";
import { DATAFORSEO_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const dataForSeoCredential: CredentialTypeDefinition = {
  type: DATAFORSEO_CREDENTIAL,
  label: "DataForSEO API",
  fields: z.object({
    /** From DataForSEO: API Access. The login is the email address of the account. */
    login: z.string().min(1).meta({ title: "API Login", placeholder: "you@example.com" }),
    /** The API password of the page API Access. It is not the password of the account. */
    password: z.string().min(1).meta({ title: "API Password" }),
  }),
  secretFields: ["password"],
  icon: "Key01Icon",
  iconUrl: DATAFORSEO_ICON,
  async test(credential) {
    const access = dataForSeoAccess(credential);
    await callDataForSeo(
      access,
      { method: "GET", path: "/appendix/user_data" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
