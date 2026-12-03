// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { MATRIX_CREDENTIAL, callMatrix, matrixAccess } from "./api";
import { MATRIX_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const matrixCredential: CredentialTypeDefinition = {
  type: MATRIX_CREDENTIAL,
  label: "Matrix access token",
  fields: z.object({
    /** The homeserver base URL, for example https://matrix.org. */
    homeserverUrl: z.string().min(1).meta({
      title: "Homeserver URL",
      description: "The Matrix homeserver base URL, for example https://matrix.org",
    }),
    /** Access token from Matrix. */
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description: "Matrix access token",
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: MATRIX_ICON,
  async test(credential) {
    const access = matrixAccess(credential);
    await callMatrix(
      access,
      {
        method: "GET",
        path: "/_matrix/client/v3/account/whoami",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
