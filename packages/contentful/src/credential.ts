// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  CONTENTFUL_DELIVERY_CREDENTIAL,
  CONTENTFUL_MANAGEMENT_CREDENTIAL,
  callContentful,
  contentfulAccess,
  REGIONS,
} from "./api";
import { CONTENTFUL_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

const region = z
  .enum(REGIONS)
  .default("us")
  .meta({
    title: "Data Region",
    labels: { us: "US", eu: "EU" },
    hints: {
      us: "Hosts: cdn.contentful.com, preview.contentful.com, api.contentful.com",
      eu: "Hosts: cdn.eu.contentful.com, preview.eu.contentful.com, api.eu.contentful.com",
    },
  });

export const contentfulDeliveryCredential: CredentialTypeDefinition = {
  type: CONTENTFUL_DELIVERY_CREDENTIAL,
  label: "Contentful Delivery API",
  fields: z.object({
    /** From Settings > API keys in Contentful. */
    spaceId: z.string().min(1).meta({ title: "Space ID", placeholder: "Space ID" }),
    deliveryToken: z.string().min(1).meta({
      title: "Content Delivery API Access Token",
      description: "Reads published content",
    }),
    previewToken: z.string().optional().meta({
      title: "Content Preview API Access Token",
      description: "Reads draft content. Only the Preview API needs it",
    }),
    region,
  }),
  secretFields: ["deliveryToken", "previewToken"],
  icon: "Database01Icon",
  iconUrl: CONTENTFUL_ICON,
  async test(credential) {
    const access = contentfulAccess(credential, "delivery");
    if (!access.spaceId) throw new Error('The credential has no "spaceId"');
    await callContentful(
      access,
      { method: "GET", path: `/spaces/${encodeURIComponent(access.spaceId)}` },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};

export const contentfulManagementCredential: CredentialTypeDefinition = {
  type: CONTENTFUL_MANAGEMENT_CREDENTIAL,
  label: "Contentful Management API",
  fields: z.object({
    /** A personal access token, or an OAuth token, from Settings > CMA tokens in Contentful. */
    accessToken: z.string().min(1).meta({
      title: "Content Management API Token",
      description: "A personal access token",
    }),
    spaceId: z.string().optional().meta({
      title: "Space ID",
      description: "The default space of the nodes. A node can use another space",
    }),
    region,
    /** Only the trigger needs it. */
    webhookSigningSecret: z.string().optional().meta({
      title: "Webhook Signing Secret",
      description:
        "A secret of 64 characters. The trigger needs it to check each request. Contentful has one secret for all webhooks of a space",
    }),
  }),
  secretFields: ["accessToken", "webhookSigningSecret"],
  icon: "Database01Icon",
  iconUrl: CONTENTFUL_ICON,
  async test(credential) {
    const access = contentfulAccess(credential, "management");
    const options = { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS };
    // Without a space ID, the call reads the list of spaces.
    await callContentful(
      access,
      access.spaceId
        ? { method: "GET", path: `/spaces/${encodeURIComponent(access.spaceId)}` }
        : { method: "GET", path: "/spaces", query: { limit: 1 } },
      options,
    );
  },
};
