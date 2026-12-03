// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callMedium, MEDIUM_CREDENTIAL, mediumAccess } from "./api";
import { mediumConfig } from "./config";
import { MEDIUM_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "medium.api",
  label: "Medium",
  description:
    "Get your Medium profile, list publications, create posts, and get publication contributors",
  category: "integration",
  app: "Medium",
  actions: [
    { label: "Get my profile", config: { resource: "user", operation: "getMe" } },
    { label: "List publications", config: { resource: "publication", operation: "list" } },
    {
      label: "Get publication contributors",
      config: { resource: "publication", operation: "getContributors" },
    },
    { label: "Create a post", config: { resource: "post", operation: "create" } },
  ],
  icon: "QuillWrite01Icon",
  iconUrl: MEDIUM_ICON,
  config: mediumConfig,
  defaultConfig: {
    resource: "user",
    operation: "getMe",
    contentFormat: "markdown",
    publishStatus: "public",
    license: "all-rights-reserved",
    notifyFollowers: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [MEDIUM_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "user")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = mediumAccess(credential);
    const request = buildRequest(config);
    const data = await callMedium(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
