// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callMastodon, MASTODON_CREDENTIAL, mastodonAccess } from "./api";
import { MASTODON_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const mastodonCredential: CredentialTypeDefinition = {
  type: MASTODON_CREDENTIAL,
  label: "Mastodon access token",
  fields: z.object({
    instanceUrl: z.string().url().meta({
      title: "Instance URL",
      description: "Your Mastodon instance",
      placeholder: "https://mastodon.social",
    }),
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description: "Create an application in Preferences > Development and copy its access token",
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: MASTODON_ICON,
  async test(credential) {
    const access = mastodonAccess(credential);
    await callMastodon(
      access,
      { method: "GET", path: "/api/v1/accounts/verify_credentials" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
