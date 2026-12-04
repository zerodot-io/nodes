// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callTodoist, TODOIST_CREDENTIAL, todoistAccess } from "./api";
import { TODOIST_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const todoistCredential: CredentialTypeDefinition = {
  type: TODOIST_CREDENTIAL,
  label: "Todoist API Token",
  fields: z.object({
    /** API token from Todoist settings. */
    apiToken: z.string().min(1).meta({
      title: "API Token",
      description: "API token from Todoist Settings > Integrations > Developer",
    }),
  }),
  secretFields: ["apiToken"],
  icon: "Key01Icon",
  iconUrl: TODOIST_ICON,
  async test(credential) {
    const access = todoistAccess(credential);
    await callTodoist(
      access,
      {
        method: "GET",
        path: "/api/v1/projects",
        query: { limit: 1 },
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
