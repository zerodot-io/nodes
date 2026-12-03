// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callYourls, YOURLS_CREDENTIAL, yourlsAccess } from "./api";
import { yourlsConfig } from "./config";
import { YOURLS_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "yourls.api",
  label: "YOURLS",
  description: "Shorten URLs, expand short links, and read statistics in YOURLS",
  category: "integration",
  app: "YOURLS",
  actions: [
    { label: "Shorten a URL", config: { resource: "url", operation: "shorten" } },
    { label: "Expand a URL", config: { resource: "url", operation: "expand" } },
    { label: "Get URL stats", config: { resource: "url", operation: "stats" } },
    { label: "Get database stats", config: { resource: "db", operation: "stats" } },
  ],
  icon: "Link01Icon",
  iconUrl: YOURLS_ICON,
  config: yourlsConfig,
  defaultConfig: {
    resource: "url",
    operation: "shorten",
    timeoutMs: 30_000,
  },
  credentialTypes: [YOURLS_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "url")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = yourlsAccess(credential);
    const request = buildRequest(config);
    const data = await callYourls(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
