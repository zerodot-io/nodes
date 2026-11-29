// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  appAccessToken,
  callWhatsApp,
  DEFAULT_VERSION,
  WHATSAPP_CREDENTIAL,
  WHATSAPP_TRIGGER_CREDENTIAL,
  whatsappAccess,
  whatsappAppAccess,
} from "./api";
import { WHATSAPP_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const whatsappCredential: CredentialTypeDefinition = {
  type: WHATSAPP_CREDENTIAL,
  label: "WhatsApp API",
  fields: z.object({
    /** A permanent System User token. The test token of the API Setup page ends in 24 hours. */
    accessToken: z.string().min(1).meta({ placeholder: "EAAG…" }),
    /** The ID of the WhatsApp Business Account, from the API Setup page of the Meta app. */
    businessAccountId: z.string().min(1).meta({ placeholder: "WhatsApp Business Account ID" }),
  }),
  secretFields: ["accessToken"],
  icon: "WhatsappIcon",
  iconUrl: WHATSAPP_ICON,
  async test(credential) {
    const access = whatsappAccess(credential);
    await callWhatsApp(
      access,
      {
        method: "GET",
        path: `/${encodeURIComponent(access.businessAccountId)}`,
        query: { fields: "id,name" },
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS, version: DEFAULT_VERSION },
    );
  },
};

export const whatsappTriggerCredential: CredentialTypeDefinition = {
  type: WHATSAPP_TRIGGER_CREDENTIAL,
  label: "WhatsApp Trigger API",
  fields: z.object({
    /** The App ID, from App Settings > Basic in the Meta app. */
    appId: z.string().min(1).meta({ placeholder: "App ID of the Meta app" }),
    /** The App secret. The trigger signs and checks the webhook with it. */
    appSecret: z.string().min(1).meta({ placeholder: "App secret of the Meta app" }),
  }),
  secretFields: ["appSecret"],
  icon: "WhatsappIcon",
  iconUrl: WHATSAPP_ICON,
  async test(credential) {
    await appAccessToken(whatsappAppAccess(credential), {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      timeoutMs: TIMEOUT_MS,
    });
  },
};
