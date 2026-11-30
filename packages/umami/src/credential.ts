// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callUmami, UMAMI_CREDENTIAL, umamiAccess } from "./api";
import { UMAMI_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const umamiCredential: CredentialTypeDefinition = {
  type: UMAMI_CREDENTIAL,
  label: "Umami",
  fields: z.object({
    mode: z
      .enum(["cloud", "selfHosted"])
      .default("cloud")
      .meta({
        title: "Type",
        labels: { cloud: "Umami Cloud", selfHosted: "Self-hosted" },
      }),
    /** Cloud: from the API keys page of Umami Cloud. Self-hosted: from Settings, API keys. */
    apiKey: z.string().optional().meta({
      title: "API Key",
      description:
        "Needed for Umami Cloud. For a self-hosted server, use an API key, or a user name and a password",
    }),
    /** The address of the server. Self-hosted only. */
    baseUrl: z
      .string()
      .optional()
      .meta({
        title: "Server URL",
        placeholder: "https://umami.example.com",
        description: "Self-hosted only. The address of your Umami server",
        showWhen: [{ mode: ["selfHosted"] }],
      }),
    username: z
      .string()
      .optional()
      .meta({
        title: "User Name",
        description: "Self-hosted only. Not needed when you use an API key",
        showWhen: [{ mode: ["selfHosted"] }],
      }),
    password: z
      .string()
      .optional()
      .meta({
        title: "Password",
        description: "Self-hosted only. Not needed when you use an API key",
        showWhen: [{ mode: ["selfHosted"] }],
      }),
  }),
  secretFields: ["apiKey", "password"],
  icon: "ChartLineData01Icon",
  iconUrl: UMAMI_ICON,
  async test(credential) {
    const access = umamiAccess(credential);
    // A read of the account works with every key and every login.
    await callUmami(
      access,
      { method: "GET", path: "/me" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
