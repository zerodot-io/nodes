// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callPostBridge, POST_BRIDGE_API, POST_BRIDGE_CREDENTIAL, postBridgeAccess } from "./api";
import { POST_BRIDGE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const postBridgeCredential: CredentialTypeDefinition = {
  type: POST_BRIDGE_CREDENTIAL,
  label: "Post Bridge API",
  fields: z.object({
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "The API key from your Post Bridge account",
    }),
    baseUrl: z
      .string()
      .optional()
      .meta({
        title: "Base URL",
        placeholder: POST_BRIDGE_API,
        description: `Optional. Empty means ${POST_BRIDGE_API}`,
      }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: POST_BRIDGE_ICON,
  async test(credential) {
    const access = postBridgeAccess(credential);
    await callPostBridge(
      access,
      { method: "GET", path: "/v1/social-accounts", query: { limit: 1 } },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
