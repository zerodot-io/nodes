// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the Simple Analytics API pages:
// Stats API, Export API, and Admin API.

export const RESOURCES = ["stats", "export", "website"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  stats: ["get", "getEvents"],
  export: ["getDataPoints"],
  website: ["getAll", "add"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const INTERVALS = ["hour", "day", "week", "month", "year"] as const;
export const DEVICE_TYPES = ["mobile", "tablet", "desktop", "tv"] as const;
export const EXPORT_TYPES = ["pageviews", "events", "all"] as const;
export const EXPORT_FORMATS = ["csv", "csv-excel", "tsv", "json", "ndjson"] as const;

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

const isStats = on({ stats: ["get", "getEvents"] });

export const simpleAnalyticsConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("stats")
      .meta({
        labels: { stats: "Stats", export: "Export", website: "Website" },
        hints: {
          stats: "Counts of page views, visitors, pages, referrers, devices, and events",
          export: "Raw page views and events, one row for each data point",
          website: "The websites of your account",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("get")
      .meta({
        labels: {
          get: "Get Stats",
          getEvents: "Get Event Totals",
          getDataPoints: "Export Data Points",
          getAll: "Get Many",
          add: "Add",
        },
        hints: {
          get: "Get the numbers of a website for a time range",
          getEvents: "Get the totals of the events of a website",
          getDataPoints: "Get raw page views or events, without sampling",
          getAll: "Get all websites of your account",
          add: "Add a website to your default team",
        },
      }),

    hostname: z
      .string()
      .optional()
      .meta({
        ...on({ stats: ["get", "getEvents"], export: ["getDataPoints"], website: ["add"] }),
        title: "Hostname",
        placeholder: "example.com",
        description: "The domain of the website",
        requiredWhenShown: true,
      }),

    // stats
    path: z
      .string()
      .optional()
      .meta({
        ...isStats,
        title: "Path",
        placeholder: "/contact",
        description: "Get the data of one page only. This needs an API key. Empty: the full site",
      }),
    fields: z
      .string()
      .optional()
      .meta({
        ...on({ stats: ["get"], export: ["getDataPoints"] }),
        title: "Fields",
        placeholder: "pageviews,visitors,histogram",
        description:
          "Comma separated. Stats: pageviews, visitors, histogram, pages, countries, referrers, utm_sources, utm_mediums, utm_campaigns, utm_contents, utm_terms, browser_names, os_names, device_types, seconds_on_page. Export: for example added_iso, path, country_code, datapoint",
      }),
    events: z
      .string()
      .default("*")
      .meta({
        ...on({ stats: ["getEvents"] }),
        title: "Events",
        description: "Comma separated event names. Use * for all events (at most 1000)",
      }),
    start: z
      .string()
      .optional()
      .meta({
        ...on({ stats: ["get", "getEvents"], export: ["getDataPoints"] }),
        title: "Start",
        placeholder: "today-30d",
        description:
          "YYYY-MM-DD or a placeholder such as today, yesterday, or today-30d. Export also takes YYYY-MM-DDTHH for one hour",
      }),
    end: z
      .string()
      .optional()
      .meta({
        ...on({ stats: ["get", "getEvents"], export: ["getDataPoints"] }),
        title: "End",
        placeholder: "today",
        description: "The same formats as Start",
      }),
    timezone: z
      .string()
      .optional()
      .meta({
        ...on({ stats: ["get", "getEvents"], export: ["getDataPoints"], website: ["add"] }),
        title: "Time Zone",
        placeholder: "Europe/Amsterdam",
        description: "A name from the tz database. Empty: the setting of the website (export: UTC)",
      }),
    interval: z
      .enum(INTERVALS)
      .optional()
      .meta({
        ...on({ stats: ["get"] }),
        title: "Interval",
        description: "The step of the histogram. Empty: day",
      }),
    info: z
      .boolean()
      .default(true)
      .meta({
        ...on({ stats: ["get", "getEvents"] }),
        title: "Info",
        description: "Add more information about the fields to the answer",
      }),
    statsLimit: z
      .number()
      .int()
      .min(1)
      .max(1000)
      .default(50)
      .meta({
        ...on({ stats: ["get", "getEvents"] }),
        title: "Limit",
        description: "The most items for each field (1 to 1000)",
      }),
    filters: z
      .object({
        page: z.string().meta({ description: "One page, such as /contact" }),
        pages: z
          .string()
          .meta({ description: "Comma separated pages. A trailing * matches the start of a path" }),
        country: z.string().meta({ description: "A country code, such as NL" }),
        referrer: z.string().meta({ description: "A normalized referrer" }),
        utm_source: z.string().meta({ title: "UTM Source" }),
        utm_medium: z.string().meta({ title: "UTM Medium" }),
        utm_campaign: z.string().meta({ title: "UTM Campaign" }),
        utm_content: z.string().meta({ title: "UTM Content" }),
        utm_term: z.string().meta({ title: "UTM Term" }),
        browser_name: z.string().meta({ title: "Browser Name" }),
        os_name: z.string().meta({ title: "OS Name" }),
        device_type: z.enum(DEVICE_TYPES).meta({ title: "Device Type" }),
        metadata: z.string().meta({
          description:
            'A JSON object of exact metadata filters, such as {"app_id":"nl-123"}. Use the key without the type suffix',
        }),
      })
      .partial()
      .default({})
      .meta({ ...isStats, title: "Filters" }),

    // export
    exportType: z
      .enum(EXPORT_TYPES)
      .default("pageviews")
      .meta({
        ...on({ export: ["getDataPoints"] }),
        title: "Type",
        description: "Page views, events, or both. Both needs Fields",
      }),
    format: z
      .enum(EXPORT_FORMATS)
      .default("json")
      .meta({
        ...on({ export: ["getDataPoints"] }),
        title: "Format",
        description:
          "json gives the data points and the meta. ndjson gives one item for each data point. The text formats give one text value",
      }),
    robots: z
      .boolean()
      .default(false)
      .meta({
        ...on({ export: ["getDataPoints"] }),
        title: "Include Robots",
        description: "Add the data points of robots",
      }),

    // website
    isPublic: z
      .boolean()
      .default(false)
      .meta({
        ...on({ website: ["add"] }),
        title: "Public",
        description: "Make the stats of the website public",
      }),
    label: z
      .string()
      .optional()
      .meta({
        ...on({ website: ["add"] }),
        title: "Label",
        description: "A note for the website",
      }),

    timeoutMs: z.number().int().min(1).max(300_000).default(30_000),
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
  });

export type SimpleAnalyticsConfig = z.output<typeof simpleAnalyticsConfig>;
