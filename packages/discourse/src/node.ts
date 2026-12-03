// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { DISCOURSE_CREDENTIAL, callDiscourse, discourseAccess } from "./api";
import { discourseConfig } from "./config";
import { DISCOURSE_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "discourse.api",
  label: "Discourse",
  description: "Create and manage topics, posts, and users in Discourse",
  category: "integration",
  app: "Discourse",
  actions: [
    { label: "Create a topic", config: { resource: "topic", operation: "create" } },
    { label: "Get a topic", config: { resource: "topic", operation: "get" } },
    { label: "List latest topics", config: { resource: "topic", operation: "listLatest" } },
    { label: "Create a post or reply", config: { resource: "post", operation: "create" } },
    { label: "Get a user", config: { resource: "user", operation: "get" } },
  ],
  icon: "Comment01Icon",
  iconUrl: DISCOURSE_ICON,
  config: discourseConfig,
  defaultConfig: {
    resource: "topic",
    operation: "create",
    timeoutMs: 30_000,
  },
  credentialTypes: [DISCOURSE_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "topic")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = discourseAccess(credential);
    const request = buildRequest(config);
    const data = await callDiscourse(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
