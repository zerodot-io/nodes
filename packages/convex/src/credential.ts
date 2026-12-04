// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { CONVEX_CREDENTIAL, callConvex, convexAccess } from "./api";
import { CONVEX_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const convexCredential: CredentialTypeDefinition = {
  type: CONVEX_CREDENTIAL,
  label: "Convex connection",
  fields: z.object({
    /** The Convex deployment URL, such as https://happy-animal-123.convex.cloud. */
    deploymentUrl: z.string().min(1).meta({
      title: "Deployment URL",
      description: "The Convex deployment URL, such as https://happy-animal-123.convex.cloud",
    }),
    /** How to authenticate with Convex. */
    authType: z
      .enum(["none", "bearer"])
      .default("none")
      .meta({
        title: "Auth Type",
        description: "Use bearer when calling functions that require a user token",
        labels: {
          none: "None",
          bearer: "Bearer token",
        },
      }),
    /** Optional user token for bearer authentication. */
    token: z.string().optional().meta({
      title: "Token",
      description: "User token used as a Bearer token when Auth Type is Bearer token",
    }),
  }),
  secretFields: ["token"],
  icon: "Database01Icon",
  iconUrl: CONVEX_ICON,
  async test(credential) {
    const access = convexAccess(credential);
    // A nonexistent function returns a 200 error response when the deployment is reachable.
    try {
      await callConvex(
        access,
        "query",
        "__zerodot_connectivity_test__:ping",
        {},
        {
          signal: AbortSignal.timeout(TIMEOUT_MS),
          timeoutMs: TIMEOUT_MS,
        },
      );
    } catch (error) {
      if (
        error instanceof Error &&
        error.name === "ConvexError" &&
        (error as { status?: number }).status === 200
      ) {
        return;
      }
      throw error;
    }
  },
};
