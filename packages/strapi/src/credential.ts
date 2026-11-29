// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  callStrapi,
  loginOf,
  STRAPI_API_TOKEN,
  STRAPI_PASSWORD,
  StrapiError,
  strapiAccess,
} from "./api";
import { STRAPI_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

const url = z.string().min(1).meta({
  title: "URL",
  placeholder: "https://cms.example.com",
  description: "The address of the Strapi server. Do not add /api",
});

const version = z
  .enum(["v5", "v4"])
  .optional()
  .meta({
    title: "API Version",
    labels: { v5: "Strapi 5", v4: "Strapi 4" },
    hints: {
      v5: "Entries have a documentId and flat fields. This is the default",
      v4: "Entries have a numeric id and the fields are in attributes",
    },
  });

/** The webhook fields. Strapi sends the header with each webhook. Only the trigger needs them. */
const webhookFields = {
  webhookHeader: z.string().optional().meta({
    title: "Webhook Header Name",
    placeholder: "authorization",
    description:
      "The name of the header that you set in the webhook in the Strapi admin panel. The default is authorization",
  }),
  webhookSecret: z.string().optional().meta({
    title: "Webhook Header Value",
    description:
      "The value of that header. The trigger refuses a request when the value is not the same",
  }),
};

export const strapiApiTokenCredential: CredentialTypeDefinition = {
  type: STRAPI_API_TOKEN,
  label: "Strapi API token",
  fields: z.object({
    url,
    /** From Settings > API Tokens in the Strapi admin panel. */
    apiToken: z.string().min(1).meta({ title: "API Token", placeholder: "API token" }),
    version,
    ...webhookFields,
  }),
  secretFields: ["apiToken", "webhookSecret"],
  icon: "Database01Icon",
  iconUrl: STRAPI_ICON,
  async test(credential) {
    const access = strapiAccess(credential);
    // Strapi has no "who am I" route for an API token. A bad token gives 401. A good token that
    // cannot read the users gives 403, and this is fine for a test.
    try {
      await callStrapi(
        access,
        { method: "GET", path: "/users/count" },
        { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
      );
    } catch (error) {
      if (!(error instanceof StrapiError) || error.status !== 403) throw error;
    }
  },
};

export const strapiPasswordCredential: CredentialTypeDefinition = {
  type: STRAPI_PASSWORD,
  label: "Strapi user login",
  fields: z.object({
    url,
    identifier: z.string().min(1).meta({
      title: "Email Or Username",
      description: "The email address or the user name of a user of the Users & Permissions plugin",
    }),
    password: z.string().min(1).meta({ placeholder: "Password" }),
    version,
    ...webhookFields,
  }),
  secretFields: ["password", "webhookSecret"],
  icon: "Database01Icon",
  iconUrl: STRAPI_ICON,
  async test(credential) {
    const access = strapiAccess(credential);
    const options = { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS };
    await loginOf(access, options);
    await callStrapi(access, { method: "GET", path: "/users/me", auth: "user" }, options);
  },
};
