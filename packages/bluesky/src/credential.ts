// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import { BLUESKY_CREDENTIAL, blueskyService, createSession } from "./api";
import { BLUESKY_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

/** Checks the credential by creating a session. */
async function check({ type, data }: ResolvedCredential): Promise<void> {
  if (type !== BLUESKY_CREDENTIAL) throw new Error("The credential type is wrong");
  const service = blueskyService(data);
  const identifier = typeof data.identifier === "string" ? data.identifier.trim() : "";
  const appPassword = typeof data.appPassword === "string" ? data.appPassword : "";
  if (!identifier) throw new Error('The credential has no "identifier"');
  if (!appPassword) throw new Error('The credential has no "appPassword"');
  const session = await createSession(
    { service, identifier, appPassword },
    { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
  );
  if (!session.accessJwt) throw new Error("Bluesky did not return an access token");
}

export const blueskyCredential: CredentialTypeDefinition = {
  type: BLUESKY_CREDENTIAL,
  label: "Bluesky app password",
  fields: z.object({
    identifier: z.string().min(1).meta({
      title: "Identifier",
      description: "Handle (e.g. alice.bsky.social) or DID",
      placeholder: "alice.bsky.social",
    }),
    appPassword: z.string().min(1).meta({
      title: "App Password",
      description: "Create one in Bluesky Settings > App passwords",
      placeholder: "xxxx-xxxx-xxxx-xxxx",
    }),
    service: z.string().default("https://bsky.social").meta({
      title: "Service URL",
      description: "Your Bluesky/PDS service URL",
      placeholder: "https://bsky.social",
    }),
  }),
  secretFields: ["appPassword"],
  icon: "Key01Icon",
  iconUrl: BLUESKY_ICON,
  test: check,
};
