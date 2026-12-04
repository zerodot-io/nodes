// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { login, logout, PIHOLE_CREDENTIAL, piholeAccess } from "./api";
import { PIHOLE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const piholeCredential: CredentialTypeDefinition = {
  type: PIHOLE_CREDENTIAL,
  label: "Pi-hole API",
  fields: z.object({
    /** Base URL of the Pi-hole instance, for example `http://pi.hole`. */
    baseUrl: z.string().min(1).meta({
      title: "Base URL",
      description: "The Pi-hole URL, for example http://pi.hole",
    }),
    /** Pi-hole password or app password. */
    password: z.string().min(1).meta({
      title: "Password",
      description: "Pi-hole password or app password",
    }),
  }),
  secretFields: ["password"],
  icon: "Key01Icon",
  iconUrl: PIHOLE_ICON,
  async test(credential) {
    const access = piholeAccess(credential);
    const options = { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS };
    const session = await login(access, options);
    await logout(access, session, options);
  },
};
