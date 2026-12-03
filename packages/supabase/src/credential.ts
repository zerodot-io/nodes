// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callSupabase, SUPABASE_CREDENTIAL, supabaseAccess } from "./api";
import { SUPABASE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const supabaseCredential: CredentialTypeDefinition = {
  type: SUPABASE_CREDENTIAL,
  label: "Supabase API key",
  fields: z.object({
    /** The Supabase project URL, such as https://your-project.supabase.co. */
    projectUrl: z.string().min(1).meta({
      title: "Project URL",
      description: "The Supabase project URL, such as https://your-project.supabase.co",
    }),
    /** The Supabase API key (anon or service role key). */
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description:
        "A Supabase project API key. Use the service role key for server-side access, or the anon key for public access",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: SUPABASE_ICON,
  async test(credential) {
    const access = supabaseAccess(credential);
    // The root REST endpoint returns the OpenAPI spec when the key is accepted.
    await callSupabase(
      access,
      { method: "GET", table: "", query: {} },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
