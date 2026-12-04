// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { runSubstack } from "./api";
import { substackConfig } from "./config";
import { SUBSTACK_ICON } from "./icon";

export default defineNode({
  type: "substack.api",
  label: "Substack",
  description: "Read publication metadata and recent posts from Substack via public RSS feeds",
  category: "integration",
  app: "Substack",
  actions: [
    { label: "Get publication metadata", config: { resource: "publication", operation: "get" } },
    { label: "List recent posts", config: { resource: "post", operation: "getMany" } },
  ],
  icon: "News01Icon",
  iconUrl: SUBSTACK_ICON,
  config: substackConfig,
  defaultConfig: {
    resource: "publication",
    operation: "get",
    publicationUrl: "",
    limit: 20,
    timeoutMs: 30_000,
  },
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "publication")}: ${config.operation}`
      : undefined,
  async run({ config, signal }) {
    const data = await runSubstack(config, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
