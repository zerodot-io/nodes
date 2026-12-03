// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callLinkedIn, LINKEDIN_CREDENTIAL, linkedinAccess } from "./api";
import { linkedinConfig } from "./config";
import { LINKEDIN_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "linkedin.api",
  label: "LinkedIn",
  description: "Create posts and read profile info on LinkedIn",
  category: "integration",
  app: "LinkedIn",
  actions: [
    { label: "Create a post", config: { resource: "post", operation: "create" } },
    { label: "Delete a post", config: { resource: "post", operation: "delete" } },
    { label: "Get current user", config: { resource: "user", operation: "getMe" } },
  ],
  icon: "Linkedin01Icon",
  iconUrl: LINKEDIN_ICON,
  config: linkedinConfig,
  defaultConfig: {
    resource: "post",
    operation: "create",
    timeoutMs: 30_000,
  },
  credentialTypes: [LINKEDIN_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "post")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = linkedinAccess(credential);
    const request = buildRequest(config);
    const data = await callLinkedIn(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
