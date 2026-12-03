// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callReddit, REDDIT_CREDENTIAL, redditAccess } from "./api";
import { redditConfig } from "./config";
import { REDDIT_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "reddit.api",
  label: "Reddit",
  description: "Post, search, and read content on Reddit",
  category: "integration",
  app: "Reddit",
  actions: [
    { label: "Create a post", config: { resource: "post", operation: "create" } },
    { label: "Get a post", config: { resource: "post", operation: "get" } },
    { label: "Search posts", config: { resource: "search", operation: "list" } },
    { label: "Get a subreddit", config: { resource: "subreddit", operation: "get" } },
    { label: "Get current user", config: { resource: "user", operation: "getMe" } },
  ],
  icon: "RedditIcon",
  iconUrl: REDDIT_ICON,
  config: redditConfig,
  defaultConfig: {
    resource: "post",
    operation: "create",
    kind: "self",
    limit: 25,
    sort: "relevance",
    time: "all",
    timeoutMs: 30_000,
  },
  credentialTypes: [REDDIT_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "post")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = redditAccess(credential);
    const request = buildRequest(config);
    const data = await callReddit(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
