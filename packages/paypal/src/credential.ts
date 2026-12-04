// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { getAccessToken, PAYPAL_CREDENTIAL, paypalAccess } from "./api";
import { PAYPAL_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const paypalCredential: CredentialTypeDefinition = {
  type: PAYPAL_CREDENTIAL,
  label: "PayPal app",
  fields: z.object({
    /** Client ID from the PayPal Developer Dashboard. */
    clientId: z.string().min(1).meta({
      title: "Client ID",
      description: "Client ID from the PayPal Developer Dashboard",
    }),
    /** Secret from the PayPal Developer Dashboard. */
    clientSecret: z.string().min(1).meta({
      title: "Client Secret",
      description: "Secret from the PayPal Developer Dashboard",
    }),
    /** PayPal environment to use. */
    environment: z
      .enum(["sandbox", "live"])
      .default("sandbox")
      .meta({
        title: "Environment",
        labels: { sandbox: "Sandbox", live: "Live" },
        hints: {
          sandbox: "Use the PayPal sandbox for testing",
          live: "Use the live PayPal environment",
        },
      }),
  }),
  secretFields: ["clientSecret"],
  icon: "CreditCardIcon",
  iconUrl: PAYPAL_ICON,
  async test(credential) {
    const access = paypalAccess(credential);
    await getAccessToken(access, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      timeoutMs: TIMEOUT_MS,
    });
  },
};
