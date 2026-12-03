// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { HOME_ASSISTANT_CREDENTIAL, callHomeAssistant, homeAssistantAccess } from "./api";
import { HOME_ASSISTANT_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const homeAssistantCredential: CredentialTypeDefinition = {
  type: HOME_ASSISTANT_CREDENTIAL,
  label: "Home Assistant",
  fields: z.object({
    /** Base URL of the Home Assistant instance, for example `http://homeassistant.local:8123`. */
    baseUrl: z.string().min(1).meta({
      title: "Base URL",
      description: "The Home Assistant URL, for example http://homeassistant.local:8123",
    }),
    /** Long-lived access token from the Home Assistant profile page. */
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description: "A long-lived access token from Home Assistant",
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: HOME_ASSISTANT_ICON,
  async test(credential) {
    const access = homeAssistantAccess(credential);
    await callHomeAssistant(
      access,
      {
        method: "GET",
        path: "/api/",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
