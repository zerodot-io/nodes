// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { CRISP_CREDENTIAL, callCrisp, crispAccess } from "./api";
import { CRISP_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const crispCredential: CredentialTypeDefinition = {
  type: CRISP_CREDENTIAL,
  label: "Crisp API",
  fields: z.object({
    /** Authentication tier used by Crisp. */
    tier: z
      .enum(["plugin", "website"])
      .default("plugin")
      .meta({
        title: "Tier",
        description: "The Crisp authentication tier",
        labels: {
          plugin: "Plugin",
          website: "Website",
        },
      }),
    /** Crisp token identifier. */
    identifier: z.string().min(1).meta({
      title: "Identifier",
      description: "The Crisp token identifier",
    }),
    /** Crisp token key. */
    key: z.string().min(1).meta({
      title: "Key",
      description: "The Crisp token key",
    }),
    /** Crisp website ID. Optional, but required by most operations. */
    websiteId: z.string().optional().meta({
      title: "Website ID",
      description: "The Crisp website ID. If provided, the credential test checks this website",
    }),
  }),
  secretFields: ["key"],
  icon: "Key01Icon",
  iconUrl: CRISP_ICON,
  async test(credential) {
    const access = crispAccess(credential);
    if (access.websiteId) {
      await callCrisp(
        access,
        { method: "GET", path: `/website/${encodeURIComponent(access.websiteId)}` },
        { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
      );
      return;
    }
    await callCrisp(
      access,
      { method: "GET", path: "/user/account" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
