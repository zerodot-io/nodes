// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["scrape", "crawl", "map", "search"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  scrape: ["scrapeUrl"],
  crawl: ["create", "getStatus"],
  map: ["mapUrls"],
  search: ["search"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const FORMATS = ["markdown", "html", "rawHtml", "links"] as const;
export const SEARCH_SOURCES = ["web", "images", "news"] as const;
export const SITEMAP_MODES = ["include", "skip", "only"] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const firecrawlConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("scrape")
      .meta({
        labels: {
          scrape: "Scrape",
          crawl: "Crawl",
          map: "Map",
          search: "Search",
        },
        hints: {
          scrape: "Scrape content from a single URL",
          crawl: "Crawl a website and collect pages",
          map: "Discover URLs on a website",
          search: "Search the web with Firecrawl",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("scrapeUrl")
      .meta({
        labels: {
          scrapeUrl: "Scrape URL",
          create: "Create",
          getStatus: "Get Status",
          mapUrls: "Map URLs",
          search: "Search",
        },
        hints: {
          scrapeUrl: "Scrape one page and return its content",
          create: "Start a crawl job",
          getStatus: "Get the status and results of a crawl job",
          mapUrls: "Find URLs on a website",
          search: "Search the web and get results",
        },
      }),
    url: z
      .string()
      .optional()
      .meta({
        ...on(["scrape", "crawl", "map"], "scrapeUrl", "create", "mapUrls"),
        title: "URL",
        description: "The target URL",
        requiredWhenShown: true,
      }),
    crawlId: z
      .string()
      .optional()
      .meta({
        ...on("crawl", "getStatus"),
        title: "Crawl ID",
        description: "The crawl job ID returned by Crawl Create",
        requiredWhenShown: true,
      }),
    formats: z
      .array(z.enum(FORMATS))
      .default(["markdown"])
      .meta({
        ...on("scrape", "scrapeUrl"),
        title: "Formats",
        description: "Content formats to return",
        labels: {
          markdown: "Markdown",
          html: "HTML",
          rawHtml: "Raw HTML",
          links: "Links",
        },
      }),
    onlyMainContent: z
      .boolean()
      .default(true)
      .meta({
        ...on("scrape", "scrapeUrl"),
        title: "Only Main Content",
        description: "Exclude navigation, headers, footers, and other non-main content",
      }),
    waitFor: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("scrape", "scrapeUrl"),
        title: "Wait For (ms)",
        description: "Milliseconds to wait for the page to load before scraping",
      }),
    timeout: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on(["scrape", "search"], "scrapeUrl", "search"),
        title: "Timeout (ms)",
        description: "Firecrawl request timeout in milliseconds",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on(["crawl", "map", "search"], "create", "mapUrls", "search"),
        title: "Limit",
        description: "Maximum number of pages or results",
      }),
    maxDiscoveryDepth: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("crawl", "create"),
        title: "Max Discovery Depth",
        description: "Maximum crawl depth from the starting URL",
      }),
    sitemap: z
      .enum(SITEMAP_MODES)
      .optional()
      .meta({
        ...on(["crawl", "map"], "create", "mapUrls"),
        title: "Sitemap",
        description: "How to use the website sitemap",
        labels: {
          include: "Include",
          skip: "Skip",
          only: "Only",
        },
      }),
    includeSubdomains: z
      .boolean()
      .optional()
      .meta({
        ...on("map", "mapUrls"),
        title: "Include Subdomains",
        description: "Include URLs from subdomains",
      }),
    ignoreQueryParameters: z
      .boolean()
      .optional()
      .meta({
        ...on("map", "mapUrls"),
        title: "Ignore Query Parameters",
        description: "Treat URLs that differ only by query parameters as the same URL",
      }),
    search: z
      .string()
      .optional()
      .meta({
        ...on("map", "mapUrls"),
        title: "Search",
        description: "Filter mapped URLs by a search term",
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on("search", "search"),
        title: "Query",
        description: "The search query",
        requiredWhenShown: true,
      }),
    sources: z
      .array(z.enum(SEARCH_SOURCES))
      .default(["web"])
      .meta({
        ...on("search", "search"),
        title: "Sources",
        description: "Search sources to query",
        labels: {
          web: "Web",
          images: "Images",
          news: "News",
        },
      }),
    country: z
      .string()
      .optional()
      .meta({
        ...on("search", "search"),
        title: "Country",
        description: "Country code for search results, for example us",
      }),
    pollUntilDone: z
      .boolean()
      .default(false)
      .meta({
        ...on("crawl", "create"),
        title: "Poll Until Done",
        description: "Wait for the crawl to finish and return all results",
      }),
    pollIntervalMs: z
      .number()
      .int()
      .min(250)
      .max(60_000)
      .default(2_000)
      .meta({
        ...on("crawl", "create"),
        title: "Poll Interval (ms)",
        description: "How often to check crawl status when polling",
      }),
    timeoutMs: z.number().int().min(1).max(300_000).default(30_000).meta({
      title: "Request Timeout (ms)",
      description: "Timeout for each Firecrawl API request",
    }),
  })
  .superRefine((config, context) => {
    const operations: readonly string[] = OPERATIONS_OF[config.resource];
    if (!operations.includes(config.operation)) {
      context.addIssue({
        code: "custom",
        path: ["operation"],
        message: `"${config.operation}" is not an operation of "${config.resource}"`,
      });
    }

    if (config.resource === "scrape" && config.operation === "scrapeUrl" && !config.url?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["url"],
        message: "Scrape URL needs a URL",
      });
    }
    if (config.resource === "crawl" && config.operation === "create" && !config.url?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["url"],
        message: "Crawl create needs a URL",
      });
    }
    if (
      config.resource === "crawl" &&
      config.operation === "getStatus" &&
      !config.crawlId?.trim()
    ) {
      context.addIssue({
        code: "custom",
        path: ["crawlId"],
        message: "Crawl get status needs a crawl ID",
      });
    }
    if (config.resource === "map" && config.operation === "mapUrls" && !config.url?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["url"],
        message: "Map URLs needs a URL",
      });
    }
    if (config.resource === "search" && config.operation === "search" && !config.query?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["query"],
        message: "Search needs a query",
      });
    }
  });

export type FirecrawlConfig = z.output<typeof firecrawlConfig>;
