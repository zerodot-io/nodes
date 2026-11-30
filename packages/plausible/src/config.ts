// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the Plausible APIs:
// Stats API (v2 and v1), Events API, and Sites API.

export const RESOURCES = [
  "stats",
  "event",
  "site",
  "team",
  "sharedLink",
  "goal",
  "customProperty",
  "guest",
] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  stats: ["query", "aggregate", "timeseries", "breakdown", "realtime"],
  event: ["send", "health"],
  site: ["create", "get", "getAll", "update", "delete"],
  team: ["getAll"],
  sharedLink: ["findOrCreate"],
  goal: ["getAll", "findOrCreate", "delete"],
  customProperty: ["getAll", "create", "delete"],
  guest: ["getAll", "invite", "delete"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const METRICS = [
  "visitors",
  "visits",
  "pageviews",
  "views_per_visit",
  "bounce_rate",
  "visit_duration",
  "events",
  "scroll_depth",
  "percentage",
  "conversion_rate",
  "group_conversion_rate",
  "average_revenue",
  "total_revenue",
  "time_on_page",
] as const;
export const DATE_RANGES = [
  "day",
  "24h",
  "7d",
  "28d",
  "30d",
  "91d",
  "month",
  "6mo",
  "12mo",
  "year",
  "all",
  "custom",
] as const;
export const PERIODS = ["12mo", "6mo", "month", "30d", "7d", "day", "custom"] as const;
export const INSTALLATION_TYPES = ["wordpress", "manual", "gtm"] as const;
export const GOAL_TYPES = ["event", "page"] as const;
export const GUEST_ROLES = ["viewer", "editor"] as const;

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

const isList = on({
  site: ["getAll"],
  team: ["getAll"],
  goal: ["getAll"],
  guest: ["getAll"],
});

export const plausibleConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("stats")
      .meta({
        labels: {
          stats: "Stats",
          event: "Event",
          site: "Site",
          team: "Team",
          sharedLink: "Shared Link",
          goal: "Goal",
          customProperty: "Custom Property",
          guest: "Guest",
        },
        hints: {
          stats: "Read visitors, pageviews, and other metrics (Stats API)",
          event: "Record pageviews and custom events (Events API)",
          site: "Create and manage sites (Sites API)",
          team: "List the teams of your account",
          sharedLink: "Share the dashboard of a site",
          goal: "Goals of a site",
          customProperty: "Custom properties of a site",
          guest: "People that can see or edit a site",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("query")
      .meta({
        labels: {
          query: "Query",
          aggregate: "Aggregate (v1)",
          timeseries: "Timeseries (v1)",
          breakdown: "Breakdown (v1)",
          realtime: "Get Realtime Visitors (v1)",
          send: "Send",
          health: "Check Health",
          create: "Create",
          get: "Get",
          getAll: "Get Many",
          update: "Update",
          delete: "Delete",
          findOrCreate: "Find or Create",
          invite: "Invite",
        },
        hints: {
          query: "Run a stats query (POST /api/v2/query)",
          aggregate: "Metrics for a time period (GET /api/v1/stats/aggregate)",
          timeseries: "Metrics for each time bucket (GET /api/v1/stats/timeseries)",
          breakdown: "Metrics grouped by one property (GET /api/v1/stats/breakdown)",
          realtime: "The number of visitors in the last 5 minutes",
          send: "Record a pageview or a custom event",
          health: "Check that the Plausible API works",
          create: "Create a new item",
          get: "Get one item",
          getAll: "Get many items",
          update: "Change an item",
          delete: "Delete an item. You cannot undo this",
          findOrCreate: "Get the item, or create it when it does not exist",
          invite: "Invite a guest, or get the guest that exists",
        },
      }),

    // site ID
    siteId: z
      .string()
      .optional()
      .meta({
        ...on({
          stats: ["query", "aggregate", "timeseries", "breakdown", "realtime"],
          site: ["get", "update", "delete"],
          sharedLink: ["findOrCreate"],
          goal: ["getAll", "findOrCreate", "delete"],
          customProperty: ["getAll", "create", "delete"],
          guest: ["getAll", "invite", "delete"],
        }),
        title: "Site ID",
        description: "The domain of the site, as you added it to Plausible",
        requiredWhenShown: true,
      }),

    // stats v2
    dateRange: z
      .enum(DATE_RANGES)
      .default("30d")
      .meta({
        ...on({ stats: ["query"] }),
        title: "Date Range",
        labels: {
          day: "Today",
          "24h": "Last 24 Hours",
          "7d": "Last 7 Days",
          "28d": "Last 28 Days",
          "30d": "Last 30 Days",
          "91d": "Last 91 Days",
          month: "This Month",
          "6mo": "Last 6 Months",
          "12mo": "Last 12 Months",
          year: "This Year",
          all: "All Time",
          custom: "Custom Range",
        },
      }),
    dateRangeFrom: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["stats"], operation: ["query"], dateRange: ["custom"] },
        title: "From",
        description: "ISO 8601 date or date-time, such as 2024-01-01",
        requiredWhenShown: true,
      }),
    dateRangeTo: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["stats"], operation: ["query"], dateRange: ["custom"] },
        title: "To",
        description: "ISO 8601 date or date-time, such as 2024-07-01",
        requiredWhenShown: true,
      }),
    metrics: z
      .array(z.enum(METRICS))
      .default(["visitors"])
      .meta({
        ...on({ stats: ["query", "aggregate", "timeseries", "breakdown"] }),
        description:
          "Some metrics need a filter or a dimension. The v1 endpoints support fewer metrics. See the Plausible docs",
      }),
    dimensions: z
      .string()
      .optional()
      .meta({
        ...on({ stats: ["query"] }),
        description:
          "Comma separated. For example visit:country_name, time:day, or event:props:author",
      }),
    filters: z
      .string()
      .optional()
      .meta({
        ...on({ stats: ["query", "aggregate", "timeseries", "breakdown"] }),
        description:
          'Query: a JSON array, such as [["is","visit:country_name",["Germany"]]]. v1: a text, such as visit:source==Google;event:page==/blog/*',
      }),
    orderBy: z
      .string()
      .optional()
      .meta({
        ...on({ stats: ["query"] }),
        title: "Order By",
        description: 'A JSON array, such as [["visitors","desc"]]',
      }),
    includeImports: z
      .boolean()
      .default(false)
      .meta({
        showWhen: { resource: ["stats"], operation: ["query"] },
        title: "Include Imported Data",
      }),
    includeTimeLabels: z
      .boolean()
      .default(false)
      .meta({
        showWhen: { resource: ["stats"], operation: ["query"] },
        title: "Include Time Labels",
        description: "Needs a time dimension",
      }),
    includeTotalRows: z
      .boolean()
      .default(false)
      .meta({
        showWhen: { resource: ["stats"], operation: ["query"] },
        title: "Include Total Rows",
      }),
    paginationLimit: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        showWhen: { resource: ["stats"], operation: ["query"] },
        title: "Pagination Limit",
        description: "Plausible default: 10000",
      }),
    paginationOffset: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        showWhen: { resource: ["stats"], operation: ["query"] },
        title: "Pagination Offset",
      }),

    // stats v1
    period: z
      .enum(PERIODS)
      .default("30d")
      .meta({
        ...on({ stats: ["aggregate", "timeseries", "breakdown"] }),
        labels: {
          "12mo": "Last 12 Months",
          "6mo": "Last 6 Months",
          month: "Month of the Date",
          "30d": "Last 30 Days",
          "7d": "Last 7 Days",
          day: "Day of the Date",
          custom: "Custom Range",
        },
      }),
    date: z
      .string()
      .optional()
      .meta({
        ...on({ stats: ["aggregate", "timeseries", "breakdown"] }),
        description:
          "ISO 8601 date. Empty: today. For a custom range, use two dates with a comma, such as 2021-01-01,2021-01-31",
      }),
    withImported: z
      .boolean()
      .default(false)
      .meta({
        ...on({ stats: ["aggregate", "timeseries", "breakdown"] }),
        title: "With Imported Data",
      }),
    compare: z
      .enum(["none", "previous_period"])
      .default("none")
      .meta({
        showWhen: { resource: ["stats"], operation: ["aggregate"] },
        labels: { none: "No Comparison", previous_period: "Previous Period" },
      }),
    interval: z
      .enum(["default", "day", "month"])
      .default("default")
      .meta({
        showWhen: { resource: ["stats"], operation: ["timeseries"] },
        labels: { default: "Plausible Default", day: "Day", month: "Month" },
      }),
    property: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["stats"], operation: ["breakdown"] },
          { resource: ["customProperty"], operation: ["create", "delete"] },
        ],
        description:
          "Breakdown: the property to group by, such as visit:source. Custom property: its name",
        requiredWhenShown: true,
      }),
    page: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        showWhen: { resource: ["stats"], operation: ["breakdown"] },
        description: "Page number. The first page is 1",
      }),

    // event
    domain: z
      .string()
      .optional()
      .meta({
        ...on({ event: ["send"], site: ["create", "update"] }),
        description: "The domain of the site in Plausible",
        requiredWhen: [{ resource: ["event"] }, { operation: ["create"] }],
      }),
    eventName: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["event"], operation: ["send"] },
          { resource: ["goal"], operation: ["findOrCreate"], goalType: ["event"] },
        ],
        title: "Event Name",
        description: "For an event: pageview, or the name of a custom event",
        requiredWhenShown: true,
      }),
    url: z
      .string()
      .optional()
      .meta({
        ...on({ event: ["send"] }),
        title: "URL",
        description: "The URL of the page, such as https://example.com/pricing",
        requiredWhenShown: true,
      }),
    referrer: z
      .string()
      .optional()
      .meta({ ...on({ event: ["send"] }) }),
    props: z
      .string()
      .optional()
      .meta({
        ...on({ event: ["send"] }),
        title: "Custom Properties",
        description: 'A JSON object with at most 30 keys, such as {"author":"John"}',
      }),
    revenueCurrency: z
      .string()
      .optional()
      .meta({
        ...on({ event: ["send"] }),
        title: "Revenue Currency",
        description: "ISO 4217 code, such as USD",
      }),
    revenueAmount: z
      .string()
      .optional()
      .meta({
        ...on({ event: ["send"] }),
        title: "Revenue Amount",
        description: "A number, such as 1322.22",
      }),
    interactive: z
      .boolean()
      .default(true)
      .meta({
        ...on({ event: ["send"] }),
        description: "A non-interactive event does not count for the bounce rate",
      }),
    userAgent: z
      .string()
      .optional()
      .meta({
        ...on({ event: ["send"] }),
        title: "User-Agent",
        description: "The User-Agent header. Plausible needs it to count unique visitors",
        requiredWhenShown: true,
      }),
    forwardedFor: z
      .string()
      .optional()
      .meta({
        ...on({ event: ["send"] }),
        title: "X-Forwarded-For",
        description: "The IP address of the visitor. Empty: the IP address of the sender",
      }),
    debugRequest: z
      .boolean()
      .default(false)
      .meta({
        ...on({ event: ["send"] }),
        title: "Debug Request",
        description:
          "Send X-Debug-Request. Plausible gives the IP address it sees and does not record the event",
      }),

    // site
    timezone: z
      .string()
      .optional()
      .meta({
        ...on({ site: ["create"] }),
        description: "An IANA name, such as Europe/London. Empty: Etc/UTC",
      }),
    teamId: z
      .string()
      .optional()
      .meta({
        ...on({ site: ["create", "getAll"] }),
        title: "Team ID",
        description: "Create: the team of the new site. List: only the sites of this team",
      }),
    trackerScriptConfiguration: z
      .object({
        installation_type: z.enum(INSTALLATION_TYPES),
        track_404_pages: z.boolean(),
        hash_based_routing: z.boolean(),
        outbound_links: z.boolean(),
        file_downloads: z.boolean(),
        revenue_tracking: z.boolean(),
        tagged_events: z.boolean(),
        form_submissions: z.boolean(),
        pageview_props: z.boolean(),
      })
      .partial()
      .default({})
      .meta({
        ...on({ site: ["create", "update"] }),
        title: "Tracker Script Configuration",
        description: "Only the options that you set are sent",
      }),

    // sharedLink
    name: z
      .string()
      .optional()
      .meta({
        ...on({ sharedLink: ["findOrCreate"] }),
        description: "The name of the shared link",
        requiredWhenShown: true,
      }),

    // goal
    goalType: z
      .enum(GOAL_TYPES)
      .default("event")
      .meta({
        ...on({ goal: ["findOrCreate"] }),
        title: "Goal Type",
        labels: { event: "Custom Event", page: "Pageview" },
      }),
    pagePath: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["goal"], operation: ["findOrCreate"], goalType: ["page"] },
        title: "Page Path",
        description: "A path, such as /register. It can have wildcards",
        requiredWhenShown: true,
      }),
    displayName: z
      .string()
      .optional()
      .meta({
        ...on({ goal: ["findOrCreate"] }),
        title: "Display Name",
      }),
    customProps: z
      .string()
      .optional()
      .meta({
        ...on({ goal: ["findOrCreate"] }),
        title: "Custom Props",
        description: 'A JSON object, such as {"country":"Estonia"}',
      }),
    goalId: z
      .string()
      .optional()
      .meta({
        ...on({ goal: ["delete"] }),
        title: "Goal ID",
        requiredWhenShown: true,
      }),

    // guest
    email: z
      .string()
      .optional()
      .meta({ ...on({ guest: ["invite", "delete"] }), requiredWhenShown: true }),
    role: z
      .enum(GUEST_ROLES)
      .default("viewer")
      .meta({
        ...on({ guest: ["invite"] }),
        labels: { viewer: "Viewer", editor: "Editor" },
      }),

    // lists
    returnAll: z.boolean().default(false).meta(isList),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(100)
      .meta({
        showWhen: [
          {
            resource: ["site", "team", "goal", "guest"],
            operation: ["getAll"],
            returnAll: [false],
          },
          { resource: ["stats"], operation: ["breakdown"] },
        ],
        description: "Breakdown: at most 1000",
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

export type PlausibleConfig = z.output<typeof plausibleConfig>;
