// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callSupermemory, SUPERMEMORY_API, SUPERMEMORY_CREDENTIAL, supermemoryAccess } from "./api";
import { SUPERMEMORY_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const supermemoryCredential: CredentialTypeDefinition = {
  type: SUPERMEMORY_CREDENTIAL,
  label: "Supermemory API",
  fields: z.object({
    apiKey: z.string().min(1).meta({
      title: "API Key",
      placeholder: "sm_...",
      description: "Bearer API key from your Supermemory console",
    }),
    baseUrl: z
      .string()
      .optional()
      .meta({
        title: "Base URL",
        placeholder: SUPERMEMORY_API,
        description: `Optional. Defaults to ${SUPERMEMORY_API}`,
      }),
    defaultNamespace: z.string().optional().meta({
      title: "Default Namespace",
      placeholder: "user_123",
      description: "Optional namespace used when a node leaves Namespace empty",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "BrainIcon",
  iconUrl: SUPERMEMORY_ICON,
  async test(credential) {
    const access = supermemoryAccess(credential);
    const ns = encodeURIComponent(access.defaultNamespace ?? "__zerodot_ping__");
    await callSupermemory(
      access,
      {
        method: "POST",
        path: `/ns/${ns}/list/documents`,
        query: { limit: 1 },
        body: {},
      },
      {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        timeoutMs: TIMEOUT_MS,
      },
    );
  },
};
