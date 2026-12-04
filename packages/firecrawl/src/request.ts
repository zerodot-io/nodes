// SPDX-License-Identifier: AGPL-3.0-only
import type { FirecrawlRequest } from "./api";
import type { FirecrawlConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Firecrawl ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The Firecrawl API request for one operation, without the network. */
export function buildRequest(config: FirecrawlConfig): FirecrawlRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "scrape.scrapeUrl": {
      const body: Record<string, unknown> = {
        url: need(config.url, "url", op),
        formats: config.formats.map((type) => ({ type })),
      };
      if (config.onlyMainContent !== undefined) body.onlyMainContent = config.onlyMainContent;
      if (config.waitFor !== undefined) body.waitFor = config.waitFor;
      if (config.timeout !== undefined) body.timeout = config.timeout;
      return { method: "POST", path: "/v2/scrape", body };
    }

    case "crawl.create": {
      const body: Record<string, unknown> = {
        url: need(config.url, "url", op),
      };
      if (config.limit !== undefined) body.limit = config.limit;
      if (config.maxDiscoveryDepth !== undefined) body.maxDiscoveryDepth = config.maxDiscoveryDepth;
      if (config.sitemap !== undefined) body.sitemap = config.sitemap;
      return { method: "POST", path: "/v2/crawl", body };
    }

    case "crawl.getStatus":
      return {
        method: "GET",
        path: `/v2/crawl/${id(config.crawlId, "crawlId", op)}`,
      };

    case "map.mapUrls": {
      const body: Record<string, unknown> = {
        url: need(config.url, "url", op),
      };
      const search = optionalString(config.search);
      if (search !== undefined) body.search = search;
      if (config.sitemap !== undefined) body.sitemap = config.sitemap;
      if (config.includeSubdomains !== undefined) body.includeSubdomains = config.includeSubdomains;
      if (config.ignoreQueryParameters !== undefined)
        body.ignoreQueryParameters = config.ignoreQueryParameters;
      if (config.limit !== undefined) body.limit = config.limit;
      return { method: "POST", path: "/v2/map", body };
    }

    case "search.search": {
      const body: Record<string, unknown> = {
        query: need(config.query, "query", op),
      };
      if (config.limit !== undefined) body.limit = config.limit;
      if (config.sources?.length) body.sources = config.sources;
      const country = optionalString(config.country);
      if (country !== undefined) body.country = country;
      if (config.timeout !== undefined) body.timeout = config.timeout;
      return { method: "POST", path: "/v2/search", body };
    }
  }

  throw new Error(`Unknown Firecrawl operation "${op}"`);
}
