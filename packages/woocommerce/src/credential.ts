// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callWoo, WOOCOMMERCE_CREDENTIAL, wooAccess } from "./api";
import { WOOCOMMERCE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const woocommerceCredential: CredentialTypeDefinition = {
  type: WOOCOMMERCE_CREDENTIAL,
  label: "WooCommerce API",
  fields: z.object({
    /** From WooCommerce: Settings, Advanced, REST API, Add key. */
    consumerKey: z.string().min(1).meta({ title: "Consumer Key", placeholder: "ck_..." }),
    /** From the same page. WooCommerce shows it one time only. The trigger uses it for webhooks. */
    consumerSecret: z.string().min(1).meta({ title: "Consumer Secret", placeholder: "cs_..." }),
    url: z.string().min(1).meta({ title: "WooCommerce URL", placeholder: "https://example.com" }),
    includeCredentialsInQuery: z
      .enum(["true", "false"])
      .optional()
      .meta({
        title: "Include Credentials in Query",
        labels: { true: "Yes", false: "No" },
        description:
          'Some servers do not read the Authorization header. WooCommerce then says "Consumer key is missing". Set Yes to send the key and the secret in the query',
      }),
  }),
  secretFields: ["consumerKey", "consumerSecret"],
  icon: "ShoppingCart01Icon",
  iconUrl: WOOCOMMERCE_ICON,
  async test(credential) {
    const access = wooAccess(credential);
    await callWoo(
      access,
      { method: "GET", path: "/products/categories", query: { per_page: 1 } },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
