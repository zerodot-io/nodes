// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { BLUESKY_CREDENTIAL, blueskyCredentialData, callBluesky, createSession } from "./api";
import { blueskyConfig } from "./config";
import { BLUESKY_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "bluesky.api",
  label: "Bluesky",
  description: "Create posts, search, and manage your Bluesky account",
  category: "integration",
  app: "Bluesky",
  actions: [
    { label: "Create a post", config: { resource: "post", operation: "create" } },
    { label: "Get a post", config: { resource: "post", operation: "get" } },
    { label: "Delete a post", config: { resource: "post", operation: "delete" } },
    { label: "List posts by author", config: { resource: "post", operation: "list" } },
    { label: "Get a profile", config: { resource: "profile", operation: "get" } },
    { label: "Search posts", config: { resource: "search", operation: "posts" } },
    { label: "Get timeline", config: { resource: "timeline", operation: "get" } },
  ],
  icon: "Message01Icon",
  iconUrl: BLUESKY_ICON,
  config: blueskyConfig,
  defaultConfig: {
    resource: "post",
    operation: "create",
    limit: 25,
    timeoutMs: 30_000,
  },
  credentialTypes: [BLUESKY_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "post")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const data = blueskyCredentialData(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const session = await createSession(data, options);
    const request = buildRequest(config, session.did);
    const result = await callBluesky(data.service, session, request, options);
    return {
      port: "out",
      data: result === null || result === undefined ? { success: true } : result,
    };
  },
});
