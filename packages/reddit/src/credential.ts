// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callReddit, REDDIT_CREDENTIAL, redditAccess } from "./api";
import { REDDIT_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const redditCredential: CredentialTypeDefinition = {
  type: REDDIT_CREDENTIAL,
  label: "Reddit access token",
  fields: z.object({
    /** OAuth 2.0 bearer token for the Reddit API. */
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description:
        "Reddit OAuth 2.0 bearer token. For script/app auth, obtain via Reddit API; token is used as Bearer.",
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: REDDIT_ICON,
  async test(credential) {
    const access = redditAccess(credential);
    await callReddit(
      access,
      {
        method: "GET",
        path: "/api/v1/me",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
