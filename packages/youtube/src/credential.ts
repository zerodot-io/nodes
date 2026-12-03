// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callYouTube, YOUTUBE_CREDENTIAL, youtubeAccess } from "./api";
import { YOUTUBE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const youtubeCredential: CredentialTypeDefinition = {
  type: YOUTUBE_CREDENTIAL,
  label: "YouTube access token",
  fields: z.object({
    /** OAuth 2.0 access token for YouTube Data API v3. */
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description:
        "OAuth 2.0 access token for YouTube Data API v3 (from Google OAuth). Needed for read/write operations depending on scopes",
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: YOUTUBE_ICON,
  async test(credential) {
    const access = youtubeAccess(credential);
    await callYouTube(
      access,
      {
        method: "GET",
        path: "/channels",
        query: { part: "id", mine: "true" },
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
