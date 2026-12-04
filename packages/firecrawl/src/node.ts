// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import {
  callFirecrawl,
  FIRECRAWL_CREDENTIAL,
  firecrawlAccess,
  pollCrawl,
  withAllCrawlData,
} from "./api";
import { firecrawlConfig } from "./config";
import { FIRECRAWL_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "firecrawl.api",
  label: "Firecrawl",
  description: "Scrape, crawl, map, and search the web with Firecrawl",
  category: "integration",
  app: "Firecrawl",
  actions: [
    { label: "Scrape a URL", config: { resource: "scrape", operation: "scrapeUrl" } },
    { label: "Create a crawl", config: { resource: "crawl", operation: "create" } },
    { label: "Get crawl status", config: { resource: "crawl", operation: "getStatus" } },
    { label: "Map URLs on a website", config: { resource: "map", operation: "mapUrls" } },
    { label: "Search the web", config: { resource: "search", operation: "search" } },
  ],
  icon: "Globe02Icon",
  iconUrl: FIRECRAWL_ICON,
  config: firecrawlConfig,
  defaultConfig: {
    resource: "scrape",
    operation: "scrapeUrl",
    formats: ["markdown"],
    onlyMainContent: true,
    sources: ["web"],
    pollUntilDone: false,
    pollIntervalMs: 2_000,
    timeoutMs: 30_000,
  },
  credentialTypes: [FIRECRAWL_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "scrape")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = firecrawlAccess(credential);
    const request = buildRequest(config);
    const options = { signal, timeoutMs: config.timeoutMs };

    if (config.resource === "crawl" && config.operation === "create" && config.pollUntilDone) {
      const created = await callFirecrawl(access, request, options);
      const crawlId = typeof created.id === "string" ? created.id : undefined;
      if (!crawlId) {
        throw new Error("Firecrawl crawl create did not return a crawl ID");
      }
      const data = await pollCrawl(access, crawlId, {
        ...options,
        pollIntervalMs: config.pollIntervalMs,
      });
      return { port: "out", data };
    }

    const answer = await callFirecrawl(access, request, options);

    if (config.resource === "crawl" && config.operation === "getStatus") {
      return { port: "out", data: await withAllCrawlData(access, answer, options) };
    }

    return { port: "out", data: answer };
  },
});
