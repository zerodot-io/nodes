// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callX, X_CREDENTIAL, xAccess } from "./api";
import { X_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const xCredential: CredentialTypeDefinition = {
  type: X_CREDENTIAL,
  label: "X bearer token",
  fields: z.object({
    /** Bearer token from the X Developer Portal (app-only or user-context OAuth 2.0). */
    bearerToken: z.string().min(1).meta({
      title: "Bearer Token",
      description:
        "Bearer token from the X Developer Portal (App-only or OAuth 2.0). App-only tokens work for public read endpoints; creating or deleting posts and getting the current user require a user-context token",
    }),
  }),
  secretFields: ["bearerToken"],
  icon: "Key01Icon",
  iconUrl: X_ICON,
  async test(credential) {
    const access = xAccess(credential);
    // This public endpoint works with an app-only bearer token.
    await callX(
      access,
      {
        method: "GET",
        path: "/2/users/by/username/X",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
