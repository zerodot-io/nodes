// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callRazorpay, RAZORPAY_CREDENTIAL, razorpayAccess } from "./api";
import { RAZORPAY_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const razorpayCredential: CredentialTypeDefinition = {
  type: RAZORPAY_CREDENTIAL,
  label: "Razorpay API key",
  fields: z.object({
    /** Key ID from Razorpay Dashboard > Settings > API Keys. */
    keyId: z.string().min(1).meta({
      title: "Key ID",
      description: "Razorpay API key ID from Dashboard > Settings > API Keys",
    }),
    /** Key secret from Razorpay Dashboard > Settings > API Keys. */
    keySecret: z.string().min(1).meta({
      title: "Key Secret",
      description: "Razorpay API key secret from Dashboard > Settings > API Keys",
    }),
  }),
  secretFields: ["keySecret"],
  icon: "Key01Icon",
  iconUrl: RAZORPAY_ICON,
  async test(credential) {
    const access = razorpayAccess(credential);
    await callRazorpay(
      access,
      {
        method: "GET",
        path: "/payments",
        query: { count: 1 },
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
