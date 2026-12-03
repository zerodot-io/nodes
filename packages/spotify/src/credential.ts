// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callSpotify, SPOTIFY_CREDENTIAL, spotifyAccess } from "./api";
import { SPOTIFY_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const spotifyCredential: CredentialTypeDefinition = {
  type: SPOTIFY_CREDENTIAL,
  label: "Spotify access token",
  fields: z.object({
    /** Spotify OAuth 2.0 access token from the Spotify Developer Dashboard / OAuth flow. */
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description:
        "Spotify OAuth 2.0 access token from the Spotify Developer Dashboard / OAuth flow",
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: SPOTIFY_ICON,
  async test(credential) {
    const access = spotifyAccess(credential);
    await callSpotify(
      access,
      {
        method: "GET",
        path: "/me",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
