// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callTrello, TRELLO_CREDENTIAL, trelloAccess } from "./api";
import { TRELLO_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const trelloCredential: CredentialTypeDefinition = {
  type: TRELLO_CREDENTIAL,
  label: "Trello API key and token",
  fields: z.object({
    /** API key from the Trello Power-Up admin. */
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "API key from the Trello Power-Up admin",
    }),
    /** API token from Trello. */
    apiToken: z.string().min(1).meta({
      title: "API Token",
      description: "API token that grants access to your Trello account",
    }),
  }),
  secretFields: ["apiKey", "apiToken"],
  icon: "Key01Icon",
  iconUrl: TRELLO_ICON,
  async test(credential) {
    const access = trelloAccess(credential);
    await callTrello(
      access,
      {
        method: "GET",
        path: "/1/members/me",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
