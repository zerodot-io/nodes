// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callMem0, MEM0_API, MEM0_CREDENTIAL, mem0Access } from "./api";
import { MEM0_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const mem0Credential: CredentialTypeDefinition = {
  type: MEM0_CREDENTIAL,
  label: "Mem0 API",
  fields: z.object({
    deployment: z
      .enum(["cloud", "selfHosted"])
      .default("cloud")
      .meta({
        title: "Deployment",
        labels: { cloud: "Mem0 Cloud", selfHosted: "Self-Hosted (OSS)" },
      }),
    apiKey: z.string().optional().meta({
      title: "API Key",
      placeholder: "m0-...",
      description: "Required for Mem0 Cloud. Optional for self-hosted OSS servers without auth",
    }),
    baseUrl: z
      .string()
      .optional()
      .meta({
        title: "Base URL",
        placeholder: MEM0_API,
        description: `Optional for Cloud (defaults to ${MEM0_API}). Required for self-hosted servers`,
      }),
    orgId: z.string().optional().meta({
      title: "Organization ID",
      description: "Optional Mem0 Cloud organization ID",
    }),
    projectId: z.string().optional().meta({
      title: "Project ID",
      description: "Optional Mem0 Cloud project ID",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "BrainIcon",
  iconUrl: MEM0_ICON,
  async test(credential) {
    const access = mem0Access(credential);
    const call =
      access.deployment === "cloud"
        ? ({ method: "GET", path: "/v1/ping/" } as const)
        : ({
            method: "GET",
            path: "/memories",
            query: { user_id: "__zerodot_ping__" },
          } as const);
    await callMem0(access, call, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      timeoutMs: TIMEOUT_MS,
    });
  },
};
