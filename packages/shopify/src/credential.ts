// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, OAuth2Config, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  callShopify,
  SHOPIFY_ACCESS_TOKEN_CREDENTIAL,
  SHOPIFY_API_KEY_CREDENTIAL,
  SHOPIFY_OAUTH2_CREDENTIAL,
  shopifyAccess,
  shopOf,
} from "./api";
import { SHOPIFY_ICON } from "./icon";

const TIMEOUT_MS = 10_000;
export const OAUTH2_SCOPES = ["write_orders", "read_orders", "write_products", "read_products"];

/** Fields that only the server writes, after the user connects the shop. */
const OAUTH2_TOKEN_FIELDS = [
  "accessToken",
  "refreshToken",
  "expiresAt",
  "tokenType",
  "grantedScope",
] as const;

const shopSubdomain = z.string().min(1).meta({
  title: "Shop Subdomain",
  description: "Only the subdomain, without .myshopify.com",
  placeholder: "my-shop",
});

/** The sign-in pages are on the host of the shop. Shopify needs `access_mode=value` in the sign-in address. */
export function shopifyOAuth2(data: Record<string, unknown>): OAuth2Config | null {
  let shop: string;
  try {
    shop = shopOf(data.shopSubdomain);
  } catch {
    return null;
  }
  const scope = typeof data.scope === "string" ? data.scope.trim() : "";
  return {
    authUrl: `https://${shop}.myshopify.com/admin/oauth/authorize`,
    tokenUrl: `https://${shop}.myshopify.com/admin/oauth/access_token`,
    scopes: scope ? scope.split(/[\s,]+/).filter(Boolean) : OAUTH2_SCOPES,
    authQuery: { access_mode: "value" },
    authentication: "body",
  };
}

/** Reads one product of the shop. A wrong shop, key, or token gives a clear error. */
async function check(credential: ResolvedCredential): Promise<void> {
  const access = shopifyAccess(credential);
  await callShopify(
    access,
    { method: "GET", path: "/products.json", query: { limit: 1 } },
    { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
  );
}

export const shopifyAccessTokenCredential: CredentialTypeDefinition = {
  type: SHOPIFY_ACCESS_TOKEN_CREDENTIAL,
  label: "Shopify access token",
  fields: z.object({
    shopSubdomain,
    /** The Admin API access token of a custom app. */
    accessToken: z.string().min(1).meta({ placeholder: "shpat_…" }),
    /** The secret key of the app. The trigger uses it to check the signature of a webhook. */
    appSecretKey: z.string().min(1).meta({
      title: "App Secret Key",
      description: "The secret key that the Shopify Trigger needs to check a webhook",
    }),
  }),
  secretFields: ["accessToken", "appSecretKey"],
  icon: "Key01Icon",
  iconUrl: SHOPIFY_ICON,
  test: check,
};

export const shopifyApiKeyCredential: CredentialTypeDefinition = {
  type: SHOPIFY_API_KEY_CREDENTIAL,
  label: "Shopify API key",
  fields: z.object({
    apiKey: z.string().min(1).meta({ title: "API Key" }),
    password: z.string().min(1),
    shopSubdomain,
    /** The shared secret. The trigger uses it to check the signature of a webhook. */
    sharedSecret: z.string().optional().meta({
      title: "Shared Secret",
      description: "The secret that the Shopify Trigger needs to check a webhook",
    }),
  }),
  secretFields: ["apiKey", "password", "sharedSecret"],
  icon: "Key01Icon",
  iconUrl: SHOPIFY_ICON,
  test: check,
};

export const shopifyOAuth2Credential: CredentialTypeDefinition = {
  type: SHOPIFY_OAUTH2_CREDENTIAL,
  label: "Shopify OAuth2",
  fields: z.object({
    shopSubdomain,
    /** Shopify calls the client ID "API key". */
    clientId: z
      .string()
      .min(1)
      .meta({ title: "Client ID", description: "Shopify calls it API key" }),
    /** Shopify calls the client secret "API secret key". */
    clientSecret: z.string().min(1).meta({
      title: "Client Secret",
      description: "Shopify calls it API secret key",
    }),
    /** Scopes, separated by spaces. Empty means orders and products, read and write. */
    scope: z
      .string()
      .optional()
      .meta({ placeholder: OAUTH2_SCOPES.join(" ") }),
    accessToken: z.string().min(1).optional(),
    refreshToken: z.string().min(1).optional(),
    /** ISO 8601 time. */
    expiresAt: z.iso.datetime().optional(),
    tokenType: z.string().min(1).optional(),
    grantedScope: z.string().optional(),
  }),
  secretFields: ["clientSecret", "accessToken", "refreshToken"],
  serverFields: [...OAUTH2_TOKEN_FIELDS],
  oauth2: shopifyOAuth2,
  icon: "Key01Icon",
  iconUrl: SHOPIFY_ICON,
  test: check,
};
