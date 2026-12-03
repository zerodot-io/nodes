// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { DISCOURSE_CREDENTIAL, callDiscourse, discourseAccess } from "./api";
import { DISCOURSE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const discourseCredential: CredentialTypeDefinition = {
  type: DISCOURSE_CREDENTIAL,
  label: "Discourse API key",
  fields: z.object({
    /** Base URL of the Discourse site, for example https://forum.example.com. */
    baseUrl: z.string().min(1).meta({
      title: "Base URL",
      description: "Base URL of your Discourse site, for example https://forum.example.com",
    }),
    /** API key from Discourse Admin > API > Keys. */
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "API key from Discourse Admin > API > Keys",
    }),
    /** Username associated with the API key. */
    apiUsername: z.string().min(1).meta({
      title: "API Username",
      description: "Discourse username for the API key, or system",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: DISCOURSE_ICON,
  async test(credential) {
    const access = discourseAccess(credential);
    await callDiscourse(
      access,
      {
        method: "GET",
        path: "/session/current.json",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
