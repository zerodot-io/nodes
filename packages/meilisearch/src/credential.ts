// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callMeilisearch, MEILISEARCH_CREDENTIAL, meilisearchAccess } from "./api";
import { MEILISEARCH_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const meilisearchCredential: CredentialTypeDefinition = {
  type: MEILISEARCH_CREDENTIAL,
  label: "Meilisearch API",
  fields: z.object({
    /** Base URL of the Meilisearch instance, for example `http://localhost:7700`. */
    baseUrl: z.string().min(1).default("http://localhost:7700").meta({
      title: "Base URL",
      description: "The Meilisearch URL, for example http://localhost:7700",
    }),
    /** Meilisearch API key. */
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "Meilisearch API key",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: MEILISEARCH_ICON,
  async test(credential) {
    const access = meilisearchAccess(credential);
    await callMeilisearch(
      access,
      { method: "GET", path: "/version" },
      {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        timeoutMs: TIMEOUT_MS,
      },
    );
  },
};
