// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callWordPress, WORDPRESS_CREDENTIAL, wordpressAccess } from "./api";
import { WORDPRESS_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const wordpressCredential: CredentialTypeDefinition = {
  type: WORDPRESS_CREDENTIAL,
  label: "WordPress application password",
  fields: z.object({
    /** The address of the site, for example https://example.com. */
    siteUrl: z.string().min(1).meta({
      title: "Site URL",
      placeholder: "https://example.com",
      description: "The address of the WordPress site. It starts with http:// or https://",
    }),
    /** The login name of the user. */
    username: z.string().min(1).meta({ placeholder: "Username" }),
    /** From Users > Profile > Application Passwords in WordPress. */
    applicationPassword: z.string().min(1).meta({
      placeholder: "xxxx xxxx xxxx xxxx xxxx xxxx",
      description:
        "An application password of the user. Make it in Users > Profile > Application Passwords",
    }),
  }),
  secretFields: ["applicationPassword"],
  icon: "Globe02Icon",
  iconUrl: WORDPRESS_ICON,
  async test(credential) {
    const access = wordpressAccess(credential);
    await callWordPress(
      access,
      { method: "GET", path: "/users/me", query: { context: "edit" } },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
