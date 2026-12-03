// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callGitLab, GITLAB_TOKEN_CREDENTIAL, gitlabAccess } from "./api";
import { GITLAB_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const gitlabCredential: CredentialTypeDefinition = {
  type: GITLAB_TOKEN_CREDENTIAL,
  label: "GitLab access token",
  fields: z.object({
    /** Personal, project, or group access token. */
    accessToken: z.string().min(1).meta({
      title: "Access Token",
      description: "A GitLab personal, project, or group access token",
    }),
    server: z
      .string()
      .default("https://gitlab.com/api/v4")
      .meta({
        title: "Server",
        description: "GitLab API base URL. Use the default for GitLab.com",
        placeholder: "https://gitlab.com/api/v4",
      }),
  }),
  secretFields: ["accessToken"],
  icon: "Key01Icon",
  iconUrl: GITLAB_ICON,
  async test(credential) {
    const access = gitlabAccess(credential);
    await callGitLab(
      access,
      { method: "GET", path: "/user" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
