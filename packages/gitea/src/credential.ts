// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callGitea, GITEA_CREDENTIAL, giteaAccess } from "./api";
import { GITEA_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const giteaCredential: CredentialTypeDefinition = {
  type: GITEA_CREDENTIAL,
  label: "Gitea API",
  fields: z.object({
    /** Base URL of the Gitea API, for example `https://gitea.example.com/api/v1`. */
    baseUrl: z.string().min(1).meta({
      title: "Base URL",
      description: "Gitea API base URL, for example https://gitea.example.com/api/v1",
      placeholder: "https://gitea.example.com/api/v1",
    }),
    /** Personal access token from Gitea. */
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description: "A Gitea personal access token",
    }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: GITEA_ICON,
  async test(credential) {
    const access = giteaAccess(credential);
    await callGitea(
      access,
      { method: "GET", path: "/user" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
