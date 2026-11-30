// SPDX-License-Identifier: AGPL-3.0-only
import type { LoadOptionsField } from "@zerodot/node-sdk";
import { z } from "zod";

/** The ID in the URL of a GA4 property or a view in Google Analytics. */
export const PROPERTY_URL_PATTERN = "analytics\\.google\\.com/analytics.*/p([0-9]+)";
export const VIEW_URL_PATTERN = "analytics\\.google\\.com/analytics.*p([0-9]+)";

// The shape follows the Google Analytics Data API v1beta (Google Analytics 4) and the
// Reporting API v4 (Universal Analytics). Lists use the "fixed collection" shape: a list inside an object.

export const RESOURCES = ["report", "userActivity"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  report: ["get"],
  userActivity: ["search"],
} as const satisfies Record<Resource, readonly string[]>;

export const PROPERTY_TYPES = ["ga4", "universal"] as const;
export const DATE_RANGES = [
  "last7days",
  "last30days",
  "today",
  "yesterday",
  "lastCalendarWeek",
  "lastCalendarMonth",
  "custom",
] as const;
export const ACTIVITY_TYPES = ["ECOMMERCE", "EVENT", "GOAL", "PAGEVIEW", "SCREENVIEW"] as const;

/** The most rows of one `runReport` page. */
export const GA4_PAGE_SIZE = 100_000;
/** The most sessions of one user activity page. */
export const USER_ACTIVITY_MAX_LIMIT = 500;

type Option = readonly [value: string, label: string];

const valuesOf = <const T extends readonly Option[]>(options: T) =>
  options.map(([value]) => value) as unknown as [T[number][0], ...T[number][0][]];
const labelsOf = (options: readonly Option[]) =>
  Object.fromEntries(options.map(([value, label]) => [value, label]));

const GA4_DIMENSIONS = [
  ["browser", "Browser"],
  ["campaignName", "Campaign"],
  ["city", "City"],
  ["country", "Country"],
  ["date", "Date"],
  ["deviceCategory", "Device Category"],
  ["itemName", "Item Name"],
  ["language", "Language"],
  ["pageLocation", "Page Location"],
  ["sourceMedium", "Source / Medium"],
  ["other", "Other dimensions…"],
] as const satisfies readonly Option[];

const GA4_METRICS = [
  ["active1DayUsers", "1 Day Active Users"],
  ["active28DayUsers", "28 Day Active Users"],
  ["active7DayUsers", "7 Day Active Users"],
  ["checkouts", "Checkouts"],
  ["eventCount", "Events"],
  ["screenPageViews", "Page Views"],
  ["userEngagementDuration", "Session Duration"],
  ["sessions", "Sessions"],
  ["sessionsPerUser", "Sessions per User"],
  ["totalUsers", "Total Users"],
  ["other", "Other metrics…"],
  ["custom", "Custom metric…"],
] as const satisfies readonly Option[];

const UA_DIMENSIONS = [
  ["ga:browser", "Browser"],
  ["ga:campaign", "Campaign"],
  ["ga:city", "City"],
  ["ga:country", "Country"],
  ["ga:date", "Date"],
  ["ga:deviceCategory", "Device Category"],
  ["ga:productName", "Item Name"],
  ["ga:language", "Language"],
  ["ga:pagePath", "Page"],
  ["ga:sourceMedium", "Source / Medium"],
  ["other", "Other dimensions…"],
] as const satisfies readonly Option[];

const UA_METRICS = [
  ["ga:productCheckouts", "Checkouts"],
  ["ga:totalEvents", "Events"],
  ["ga:pageviews", "Page Views"],
  ["ga:sessionDuration", "Session Duration"],
  ["ga:sessions", "Sessions"],
  ["ga:sessionsPerUser", "Sessions per User"],
  ["ga:users", "Total Users"],
  ["other", "Other metrics…"],
  ["custom", "Custom metric…"],
] as const satisfies readonly Option[];

const ga4Dimension = z
  .enum(valuesOf(GA4_DIMENSIONS))
  .default("date")
  .meta({ title: "Dimension", labels: labelsOf(GA4_DIMENSIONS) });
const ga4Metric = z
  .enum(valuesOf(GA4_METRICS))
  .default("totalUsers")
  .meta({ title: "Metric", labels: labelsOf(GA4_METRICS) });

const valueType = z
  .enum(["doubleValue", "int64Value"])
  .default("doubleValue")
  .meta({
    title: "Value Type",
    labels: { doubleValue: "Double Value", int64Value: "Integer Value" },
  });
const numericOperation = z
  .enum(["EQUAL", "GREATER_THAN", "GREATER_THAN_OR_EQUAL", "LESS_THAN", "LESS_THAN_OR_EQUAL"])
  .default("EQUAL")
  .meta({
    title: "Operation",
    labels: {
      EQUAL: "Equal",
      GREATER_THAN: "Greater Than",
      GREATER_THAN_OR_EQUAL: "Greater than or Equal",
      LESS_THAN: "Less Than",
      LESS_THAN_OR_EQUAL: "Less than or Equal",
    },
  });
const filterGroup = z
  .enum(["andGroup", "orGroup"])
  .default("andGroup")
  .meta({
    title: "Filter Expression Type",
    labels: { andGroup: "And Group", orGroup: "Or Group" },
  });

/** A name field that loads its options. The user can still type any name. */
const loadedName = (loadOptions: string, dependsOn: string[]) =>
  z
    .string()
    .optional()
    .meta({
      title: "Name",
      description: 'The API name. Used when the list name is "other"',
      ...({ loadOptions, dependsOn } satisfies LoadOptionsField),
    });

const ga4MetricName = loadedName("ga4Metrics", ["propertyId"]);
const ga4DimensionName = loadedName("ga4Dimensions", ["propertyId"]);
const uaMetricName = loadedName("uaMetrics", ["viewId"]);
const uaDimensionName = loadedName("uaDimensions", ["viewId"]);

// ---------------------------------------------------------------------------------------------
// Google Analytics 4 lists

const ga4MetricItem = z.object({
  listName: ga4Metric,
  name: ga4MetricName.meta({
    description: 'The API name of the metric. For "Custom metric", any name for the column',
  }),
  expression: z.string().optional().meta({
    title: "Expression",
    description:
      "A mathematical expression for derived metrics. For example, the metric Event count per user is eventCount/totalUsers",
  }),
  invisible: z.boolean().default(false).meta({
    title: "Invisible",
    description:
      "Whether a metric is invisible in the report response. An invisible metric has no column, but a filter, an order, or an expression can use it",
  }),
});

const ga4DimensionItem = z.object({ listName: ga4Dimension, name: ga4DimensionName });

const stringFilter = z.object({
  listName: ga4Dimension,
  name: ga4DimensionName,
  value: z.string().default(""),
  caseSensitive: z.boolean().default(true),
  matchType: z
    .enum(["BEGINS_WITH", "CONTAINS", "ENDS_WITH", "EXACT", "FULL_REGEXP", "PARTIAL_REGEXP"])
    .default("EXACT")
    .meta({
      title: "Match Type",
      labels: {
        BEGINS_WITH: "Begins With",
        CONTAINS: "Contains Value",
        ENDS_WITH: "Ends With",
        EXACT: "Exact Match",
        FULL_REGEXP: "Full Match for the Regular Expression",
        PARTIAL_REGEXP: "Partial Match for the Regular Expression",
      },
    }),
});

const inListFilter = z.object({
  listName: ga4Dimension,
  name: ga4DimensionName,
  values: z
    .string()
    .default("")
    .meta({ description: "Comma separated list of values. Must be non-empty" }),
  caseSensitive: z.boolean().default(true),
});

const dimensionNumericFilter = z.object({
  listName: ga4Dimension,
  name: ga4DimensionName,
  valueType,
  value: z.string().default(""),
  operation: numericOperation,
});

const metricNumericFilter = z.object({
  listName: ga4Metric,
  name: ga4MetricName,
  valueType,
  value: z.string().default(""),
  operation: numericOperation,
});

const betweenFilter = z.object({
  listName: ga4Metric,
  name: ga4MetricName,
  valueType,
  fromValue: z.string().default(""),
  toValue: z.string().default(""),
});

const dimensionFilters = z.object({
  filterExpressions: z
    .object({
      filterExpressionType: filterGroup,
      expression: z
        .object({
          stringFilter: z.array(stringFilter).default([]),
          inListFilter: z.array(inListFilter).default([]),
          numericFilter: z.array(dimensionNumericFilter).default([]),
        })
        .optional(),
    })
    .optional(),
});

const metricFilters = z.object({
  filterExpressions: z
    .object({
      filterExpressionType: filterGroup,
      expression: z
        .object({
          betweenFilter: z.array(betweenFilter).default([]),
          numericFilter: z.array(metricNumericFilter).default([]),
        })
        .optional(),
    })
    .optional(),
});

const orderBy = z.object({
  metricOrderBy: z
    .array(
      z.object({
        desc: z.boolean().default(false).meta({ title: "Descending" }),
        metricName: z
          .string()
          .default("")
          .meta({
            title: "Metric Name",
            ...({
              loadOptions: "ga4Metrics",
              dependsOn: ["propertyId"],
            } satisfies LoadOptionsField),
          }),
      }),
    )
    .default([]),
  dimmensionOrderBy: z
    .array(
      z.object({
        desc: z.boolean().default(false).meta({ title: "Descending" }),
        dimensionName: z
          .string()
          .default("")
          .meta({
            title: "Dimension Name",
            ...({
              loadOptions: "ga4Dimensions",
              dependsOn: ["propertyId"],
            } satisfies LoadOptionsField),
          }),
        orderType: z
          .enum([
            "ALPHANUMERIC",
            "CASE_INSENSITIVE_ALPHANUMERIC",
            "NUMERIC",
            "ORDER_TYPE_UNSPECIFIED",
          ])
          .default("ORDER_TYPE_UNSPECIFIED")
          .meta({
            title: "Order Type",
            labels: {
              ALPHANUMERIC: "Alphanumeric",
              CASE_INSENSITIVE_ALPHANUMERIC: "Case Insensitive Alphanumeric",
              NUMERIC: "Numeric",
              ORDER_TYPE_UNSPECIFIED: "Unspecified",
            },
          }),
      }),
    )
    .default([]),
});

const ga4AdditionalFields = z.object({
  currencyCode: z.string().optional().meta({
    title: "Currency Code",
    description:
      'A currency code in ISO4217 format, such as "AED", "USD", "JPY". Empty: the default currency of the property',
  }),
  dimensionFiltersUI: dimensionFilters.optional().meta({ title: "Dimensions Filters" }),
  metricAggregations: z
    .array(z.enum(["MAXIMUM", "MINIMUM", "TOTAL"]))
    .default([])
    .meta({ title: "Metric Aggregation", description: "Only when Simplify Output is off" }),
  metricsFiltersUI: metricFilters.optional().meta({ title: "Metrics Filters" }),
  keepEmptyRows: z.boolean().default(false).meta({
    title: "Keep Empty Rows",
    description:
      "Off: a row with all metrics equal to 0 is not returned. On: these rows are returned if no filter removes them",
  }),
  orderByUI: orderBy.optional().meta({
    title: "Order By",
    description: "How rows are ordered in the response",
  }),
  returnPropertyQuota: z.boolean().default(false).meta({
    title: "Return Property Quota",
    description: "Return the state of the quota of the property. Only when Simplify Output is off",
  }),
});

// ---------------------------------------------------------------------------------------------
// Universal Analytics lists

const uaMetricItem = z.object({
  listName: z
    .enum(valuesOf(UA_METRICS))
    .default("ga:users")
    .meta({ title: "Metric", labels: labelsOf(UA_METRICS) }),
  name: uaMetricName.meta({
    description: 'The name of the metric. For "Custom metric", any name for the column',
  }),
  expression: z.string().optional().meta({
    title: "Expression",
    description: "A metric expression, for example ga:totalRefunds/ga:users",
  }),
  formattingType: z
    .enum(["CURRENCY", "FLOAT", "INTEGER", "PERCENT", "TIME"])
    .default("INTEGER")
    .meta({
      title: "Formatting Type",
      description: "How the metric expression is formatted",
      labels: {
        CURRENCY: "Currency",
        FLOAT: "Float",
        INTEGER: "Integer",
        PERCENT: "Percent",
        TIME: "Time",
      },
    }),
});

const uaDimension = z
  .enum(valuesOf(UA_DIMENSIONS))
  .default("ga:date")
  .meta({ title: "Dimension", labels: labelsOf(UA_DIMENSIONS) });

const uaDimensionItem = z.object({ listName: uaDimension, name: uaDimensionName });

const uaDimensionFilter = z.object({
  listName: uaDimension,
  name: uaDimensionName,
  operator: z
    .enum([
      "BEGINS_WITH",
      "ENDS_WITH",
      "NUMERIC_EQUAL",
      "EXACT",
      "NUMERIC_GREATER_THAN",
      "NUMERIC_LESS_THAN",
      "PARTIAL",
      "REGEXP",
    ])
    .default("EXACT")
    .meta({
      title: "Operator",
      description: "Operator to use in combination with the value",
      labels: {
        BEGINS_WITH: "Begins With",
        ENDS_WITH: "Ends With",
        NUMERIC_EQUAL: "Equals (Number)",
        EXACT: "Exactly Matches",
        NUMERIC_GREATER_THAN: "Greater Than (Number)",
        NUMERIC_LESS_THAN: "Less Than (Number)",
        PARTIAL: "Partly Matches",
        REGEXP: "Regular Expression",
      },
    }),
  expressions: z.string().default("").meta({
    title: "Value",
    description: "A string or a regular expression to match against",
  }),
});

const uaAdditionalFields = z.object({
  dimensionFiltersUi: z
    .object({ filterValues: z.array(uaDimensionFilter).default([]) })
    .optional()
    .meta({ title: "Dimension Filters", description: "Dimension filters in the request" }),
  hideTotals: z.boolean().default(false).meta({
    title: "Hide Totals",
    description: "Hide the total of all metrics for all the matching rows, for every date range",
  }),
  hideValueRanges: z.boolean().default(false).meta({
    title: "Hide Value Ranges",
    description: "Hide the minimum and the maximum across all matching rows",
  }),
  includeEmptyRows: z.boolean().default(false).meta({
    title: "Include Empty Rows",
    description: "Return rows where all the metrics are equal to zero",
  }),
  useResourceQuotas: z
    .boolean()
    .default(false)
    .meta({ title: "Use Resource Quotas", description: "Turn on resource based quotas" }),
});

// ---------------------------------------------------------------------------------------------
// The node

type Rule = {
  resource: string[];
  operation?: string[];
  [field: string]: (string | boolean)[] | undefined;
};

const report = (extra: Record<string, (string | boolean)[]> = {}): Rule => ({
  resource: ["report"],
  operation: ["get"],
  ...extra,
});

const GA4: Rule = report({ propertyType: ["ga4"] });
const UNIVERSAL: Rule = report({ propertyType: ["universal"] });
const USER_ACTIVITY: Rule = { resource: ["userActivity"], operation: ["search"] };

export const analyticsConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("report")
      .meta({
        labels: { report: "Report", userActivity: "User Activity" },
        hints: {
          report: "Get the analytics data of a property or a view",
          userActivity: "Get the activity of one user",
        },
      }),
    operation: z
      .enum(["get", "search"])
      .default("get")
      .meta({
        labels: { get: "Get", search: "Search" },
        hints: {
          get: "Return the analytics data",
          search: "Return user activity data",
        },
      }),
    propertyType: z
      .enum(PROPERTY_TYPES)
      .default("ga4")
      .meta({
        showWhen: report(),
        title: "Property Type",
        description:
          "Google Analytics 4 is the latest version. Universal Analytics is an older version that is not fully functional after the end of June 2023",
        labels: { ga4: "Google Analytics 4", universal: "Universal Analytics" },
      }),
    propertyId: z
      .string()
      .optional()
      .meta({
        showWhen: GA4,
        title: "Property",
        description:
          "The ID of the property, for example 123456, or the URL of the property in Google Analytics",
        ...({
          loadOptions: "properties",
          urlPattern: PROPERTY_URL_PATTERN,
        } satisfies LoadOptionsField),
        requiredWhenShown: true,
      }),
    viewId: z
      .string()
      .optional()
      .meta({
        showWhen: [UNIVERSAL, USER_ACTIVITY],
        title: "View",
        description:
          "The ID of the view, for example 123456. For a report, the URL of the view in Google Analytics also works",
        ...({ loadOptions: "views", urlPattern: VIEW_URL_PATTERN } satisfies LoadOptionsField),
        requiredWhenShown: true,
      }),
    userId: z.string().optional().meta({
      showWhen: USER_ACTIVITY,
      title: "User ID",
      description: "ID of a user",
      requiredWhenShown: true,
    }),
    dateRange: z
      .enum(DATE_RANGES)
      .default("last7days")
      .meta({
        showWhen: report(),
        title: "Date Range",
        labels: {
          last7days: "Last 7 Days",
          last30days: "Last 30 Days",
          today: "Today",
          yesterday: "Yesterday",
          lastCalendarWeek: "Last Complete Calendar Week",
          lastCalendarMonth: "Last Complete Calendar Month",
          custom: "Custom",
        },
      }),
    startDate: z
      .string()
      .optional()
      .meta({
        showWhen: report({ dateRange: ["custom"] }),
        title: "Start",
        description: "A date in ISO 8601 format, for example 2026-01-31",
        requiredWhenShown: true,
      }),
    endDate: z
      .string()
      .optional()
      .meta({
        showWhen: report({ dateRange: ["custom"] }),
        title: "End",
        description: "A date in ISO 8601 format, for example 2026-02-28",
        requiredWhenShown: true,
      }),
    metricsGA4: z
      .object({ metricValues: z.array(ga4MetricItem).default([]) })
      .default({ metricValues: [{ listName: "totalUsers", invisible: false }] })
      .meta({
        showWhen: GA4,
        title: "Metrics",
        description:
          "The quantitative measurements of a report. For example, the metric eventCount is the total number of events. A request allows up to 10 metrics",
      }),
    dimensionsGA4: z
      .object({ dimensionValues: z.array(ga4DimensionItem).default([]) })
      .default({ dimensionValues: [{ listName: "date" }] })
      .meta({
        showWhen: GA4,
        title: "Dimensions to split by",
        description:
          "Dimensions are attributes of your data. For example, the dimension city is the city from which an event comes. A request allows up to 9 dimensions",
      }),
    metricsUA: z
      .object({ metricValues: z.array(uaMetricItem).default([]) })
      .default({ metricValues: [{ listName: "ga:users", formattingType: "INTEGER" }] })
      .meta({ showWhen: UNIVERSAL, title: "Metrics", description: "Metrics in the request" }),
    dimensionsUA: z
      .object({ dimensionValues: z.array(uaDimensionItem).default([]) })
      .default({ dimensionValues: [{ listName: "ga:date" }] })
      .meta({
        showWhen: UNIVERSAL,
        title: "Dimensions to split by",
        description:
          'Dimensions are attributes of your data. For example, the dimension ga:city is the city, for example "Paris", from which a session comes',
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        showWhen: [report(), USER_ACTIVITY],
        title: "Return All",
        description: "Whether to return all results or only up to a given limit",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(1000)
      .default(50)
      .meta({
        showWhen: [report({ returnAll: [false] }), { ...USER_ACTIVITY, returnAll: [false] }],
        title: "Limit",
        description: "Max number of results to return. User activity allows up to 500",
      }),
    simple: z.boolean().default(true).meta({
      showWhen: report(),
      title: "Simplify Output",
      description: "Whether to return a simplified version of the response instead of the raw data",
    }),
    additionalFields: ga4AdditionalFields
      .default({
        keepEmptyRows: false,
        returnPropertyQuota: false,
        metricAggregations: [],
      })
      .meta({ showWhen: GA4, title: "Additional Fields", ui: "collection" }),
    additionalFieldsUA: uaAdditionalFields
      .default({
        hideTotals: false,
        hideValueRanges: false,
        includeEmptyRows: false,
        useResourceQuotas: false,
      })
      .meta({ showWhen: UNIVERSAL, title: "Additional Fields", ui: "collection" }),
    activityTypes: z
      .array(z.enum(ACTIVITY_TYPES))
      .default([])
      .meta({
        showWhen: USER_ACTIVITY,
        title: "Activity Types",
        description: "Type of activities requested",
        labels: {
          ECOMMERCE: "Ecommerce",
          EVENT: "Event",
          GOAL: "Goal",
          PAGEVIEW: "Pageview",
          SCREENVIEW: "Screenview",
        },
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

export type AnalyticsConfig = z.output<typeof analyticsConfig>;
export type Ga4Fields = z.output<typeof ga4AdditionalFields>;
export type UaFields = z.output<typeof uaAdditionalFields>;
