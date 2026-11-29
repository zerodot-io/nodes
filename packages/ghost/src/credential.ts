// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  callGhost,
  DEFAULT_API_VERSION,
  GHOST_ADMIN_CREDENTIAL,
  GHOST_CONTENT_CREDENTIAL,
  ghostAccess,
} from "./api";
import { GHOST_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const ghostAdminCredential: CredentialTypeDefinition = {
  type: GHOST_ADMIN_CREDENTIAL,
  label: "Ghost Admin API",
  fields: z.object({
    /** The address of the Ghost admin, for example https://my-site.ghost.io. */
    url: z.string().min(1).meta({
      title: "Site URL",
      placeholder: "https://my-site.ghost.io",
      description: "The address of your Ghost site. Use the admin address if it is not the same",
    }),
    /** From Settings > Integrations > Add custom integration in Ghost. */
    apiKey: z.string().min(1).meta({
      title: "Admin API Key",
      placeholder: "id:secret",
      description: "The Admin API key of a custom integration. It has the form id:secret",
    }),
    apiVersion: z.string().default(DEFAULT_API_VERSION).meta({
      title: "Accept Version",
      placeholder: DEFAULT_API_VERSION,
      description:
        "The version of the Admin API, for example v5.0. It is the Accept-Version header",
    }),
    /** Only the trigger needs it. Ghost sets it on the webhook that the trigger makes. */
    webhookSecret: z.string().optional().meta({
      title: "Webhook Secret",
      description:
        "Needed by the trigger. A secret text that the trigger sets on each webhook. Ghost signs each request with it, and the trigger refuses a request that it cannot check",
    }),
  }),
  secretFields: ["apiKey", "webhookSecret"],
  icon: "Edit02Icon",
  iconUrl: GHOST_ICON,
  async test(credential) {
    const access = ghostAccess(credential, "admin");
    await callGhost(
      access,
      { method: "GET", path: "/tags/", query: { limit: 1 } },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};

export const ghostContentCredential: CredentialTypeDefinition = {
  type: GHOST_CONTENT_CREDENTIAL,
  label: "Ghost Content API",
  fields: z.object({
    url: z.string().min(1).meta({
      title: "Site URL",
      placeholder: "https://my-site.ghost.io",
      description: "The address of your Ghost site",
    }),
    /** From Settings > Integrations > Add custom integration in Ghost. */
    key: z.string().min(1).meta({
      title: "Content API Key",
      placeholder: "Content API key",
      description: "The Content API key of a custom integration",
    }),
    apiVersion: z.string().default(DEFAULT_API_VERSION).meta({
      title: "Accept Version",
      placeholder: DEFAULT_API_VERSION,
      description:
        "The version of the Content API, for example v5.0. It is the Accept-Version header",
    }),
  }),
  secretFields: ["key"],
  icon: "Edit02Icon",
  iconUrl: GHOST_ICON,
  async test(credential) {
    const access = ghostAccess(credential, "content");
    await callGhost(
      access,
      { method: "GET", path: "/settings/" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
