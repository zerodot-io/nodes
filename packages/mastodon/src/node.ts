// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callMastodon, MASTODON_CREDENTIAL, mastodonAccess } from "./api";
import { mastodonConfig } from "./config";
import { MASTODON_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "mastodon.api",
  label: "Mastodon",
  description: "Post statuses, read timelines, and interact on Mastodon",
  category: "integration",
  app: "Mastodon",
  actions: [
    { label: "Create a status", config: { resource: "status", operation: "create" } },
    { label: "Get a status", config: { resource: "status", operation: "get" } },
    { label: "Delete a status", config: { resource: "status", operation: "delete" } },
    { label: "Favourite a status", config: { resource: "status", operation: "favourite" } },
    { label: "Boost a status", config: { resource: "status", operation: "boost" } },
    { label: "Unboost a status", config: { resource: "status", operation: "unboost" } },
    { label: "Get home timeline", config: { resource: "timeline", operation: "home" } },
    { label: "Get public timeline", config: { resource: "timeline", operation: "public" } },
    { label: "Get current account", config: { resource: "account", operation: "verify" } },
    { label: "Get an account", config: { resource: "account", operation: "get" } },
    { label: "Search accounts", config: { resource: "account", operation: "search" } },
    { label: "Search", config: { resource: "search", operation: "query" } },
  ],
  icon: "Message01Icon",
  iconUrl: MASTODON_ICON,
  config: mastodonConfig,
  defaultConfig: {
    resource: "status",
    operation: "create",
    visibility: "public",
    sensitive: false,
    limit: 20,
    local: false,
    onlyMedia: false,
    resolve: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [MASTODON_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "status")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = mastodonAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);
    const data = await callMastodon(access, request.call, options);
    const out =
      Object.keys(data).length === 1 && "value" in data
        ? data.value
        : Object.keys(data).length > 0
          ? data
          : { success: true };
    return { port: "out", data: out };
  },
});
