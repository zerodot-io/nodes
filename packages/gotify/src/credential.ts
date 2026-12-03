// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callGotify, GOTIFY_CREDENTIAL, gotifyAccess } from "./api";
import { GOTIFY_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const gotifyCredential: CredentialTypeDefinition = {
  type: GOTIFY_CREDENTIAL,
  label: "Gotify server",
  fields: z.object({
    /** Base URL of your Gotify server, for example https://gotify.example.com. */
    serverUrl: z.string().min(1).meta({
      title: "Server URL",
      description: "Base URL of your Gotify server, for example https://gotify.example.com",
    }),
    /** Application token for sending messages. */
    appToken: z.string().min(1).meta({
      title: "App Token",
      description: "Application token for sending messages",
    }),
    /** Client token for reading and deleting messages and listing applications. */
    clientToken: z.string().optional().meta({
      title: "Client Token",
      description: "Client token for reading and deleting messages and listing applications",
    }),
  }),
  secretFields: ["appToken", "clientToken"],
  icon: "Key01Icon",
  iconUrl: GOTIFY_ICON,
  async test(credential) {
    const access = gotifyAccess(credential);
    await callGotify(
      access,
      {
        method: "GET",
        path: "/version",
        auth: "none",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
