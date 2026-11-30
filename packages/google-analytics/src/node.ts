// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import {
  ANALYTICS_OAUTH2_CREDENTIAL,
  type AnalyticsRequest,
  analyticsToken,
  type CallOptions,
  callAnalytics,
} from "./api";
import {
  type AnalyticsConfig,
  analyticsConfig,
  GA4_PAGE_SIZE,
  USER_ACTIVITY_MAX_LIMIT,
} from "./config";
import { ANALYTICS_ICON } from "./icon";
import { ga4Dimensions, ga4Metrics, properties, uaDimensions, uaMetrics, views } from "./loaders";
import {
  batchGetRequest,
  ga4Body,
  mergeUA,
  parsePropertyId,
  prepareDateRange,
  runReportRequest,
  simplifyGA4,
  simplifyUA,
  uaBody,
  userActivityBody,
  userActivityRequest,
} from "./request";

type Call = (request: AnalyticsRequest) => Promise<unknown>;
type Rec = Record<string, unknown>;

const isRecord = (value: unknown): value is Rec =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The most pages of one Return All, so a loop never runs for ever. */
const MAX_PAGES = 1000;

const dateRangeOf = (config: AnalyticsConfig) =>
  prepareDateRange(config.dateRange, { startDate: config.startDate, endDate: config.endDate });

/** A report of Google Analytics 4. */
async function ga4Report(call: Call, config: AnalyticsConfig): Promise<unknown> {
  const propertyId = parsePropertyId(config.propertyId);
  const body = ga4Body(config, dateRangeOf(config));
  let response: Rec;

  if (config.returnAll) {
    // Every page is one call. `offset` moves on by the rows we have.
    const first = await call(
      runReportRequest(propertyId, { ...body, limit: GA4_PAGE_SIZE, offset: 0 }),
    );
    response = isRecord(first) ? first : {};
    const rows = asList(response.rows);
    const total = typeof response.rowCount === "number" ? response.rowCount : rows.length;
    for (let page = 1; total > rows.length && page < MAX_PAGES; page++) {
      const next = await call(
        runReportRequest(propertyId, { ...body, limit: GA4_PAGE_SIZE, offset: rows.length }),
      );
      const more = isRecord(next) ? asList(next.rows) : [];
      if (more.length === 0) break;
      rows.push(...more);
    }
    response = { ...response, rows };
  } else {
    const answer = await call(runReportRequest(propertyId, { ...body, limit: config.limit }));
    response = isRecord(answer) ? answer : {};
  }
  return config.simple ? simplifyGA4(response) : response;
}

/** A report of Universal Analytics. */
async function universalReport(call: Call, config: AnalyticsConfig): Promise<unknown> {
  const body = uaBody(config, dateRangeOf(config));
  const quotas = config.additionalFieldsUA.useResourceQuotas;
  let reports: unknown[] = [];

  if (config.returnAll) {
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const answer = await call(batchGetRequest(pageToken ? { ...body, pageToken } : body, quotas));
      const pageReports = isRecord(answer) ? asList(answer.reports) : [];
      reports.push(...pageReports);
      const token = isRecord(pageReports[0]) ? pageReports[0].nextPageToken : undefined;
      pageToken = typeof token === "string" && token !== "" ? token : undefined;
      if (!pageToken) break;
    }
  } else {
    const answer = await call(batchGetRequest({ ...body, pageSize: config.limit }, quotas));
    reports = isRecord(answer) ? asList(answer.reports) : [];
  }

  if (config.simple) return simplifyUA(reports);
  return config.returnAll && reports.length > 1 ? mergeUA(reports) : reports;
}

/** The sessions of one user. */
async function userActivity(call: Call, config: AnalyticsConfig): Promise<unknown> {
  const body = userActivityBody(config);
  if (!config.returnAll) {
    if (config.limit > USER_ACTIVITY_MAX_LIMIT) {
      throw new Error(`"limit" is at most ${USER_ACTIVITY_MAX_LIMIT} for user activity`);
    }
    const answer = await call(userActivityRequest({ ...body, pageSize: config.limit }));
    return isRecord(answer) ? asList(answer.sessions) : [];
  }
  const sessions: unknown[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const answer = await call(userActivityRequest(pageToken ? { ...body, pageToken } : body));
    if (!isRecord(answer)) break;
    sessions.push(...asList(answer.sessions));
    pageToken =
      typeof answer.nextPageToken === "string" && answer.nextPageToken !== ""
        ? answer.nextPageToken
        : undefined;
    if (!pageToken) break;
  }
  return sessions;
}

export default defineNode({
  type: "google_analytics.api",
  label: "Google Analytics",
  description: "Get reports and user activity from Google Analytics",
  category: "integration",
  app: "Google Analytics",
  // The names of the actions of the Google Analytics node.
  actions: [
    { label: "Get a report", config: { resource: "report", operation: "get" } },
    {
      label: "Search user activity data",
      config: { resource: "userActivity", operation: "search" },
    },
  ],
  icon: "Analytics01Icon",
  iconUrl: ANALYTICS_ICON,
  config: analyticsConfig,
  // The lists of the dropdowns. A user can still type an ID or a name.
  loadOptions: { properties, views, ga4Metrics, ga4Dimensions, uaMetrics, uaDimensions },
  defaultConfig: {
    resource: "report",
    operation: "get",
    propertyType: "ga4",
    dateRange: "last7days",
    metricsGA4: { metricValues: [{ listName: "totalUsers", invisible: false }] },
    dimensionsGA4: { dimensionValues: [{ listName: "date" }] },
    metricsUA: { metricValues: [{ listName: "ga:users", formattingType: "INTEGER" }] },
    dimensionsUA: { dimensionValues: [{ listName: "ga:date" }] },
    returnAll: false,
    limit: 50,
    simple: true,
    activityTypes: [],
    timeoutMs: 30_000,
  },
  credentialTypes: [ANALYTICS_OAUTH2_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.operation)}: ${String(config.resource ?? "report")}`
      : undefined,
  async run({ config, credential, signal }) {
    const options: CallOptions = { signal, timeoutMs: config.timeoutMs };
    const token = analyticsToken(credential);
    const call: Call = (request) => callAnalytics(token, request, options);

    if (config.resource === "userActivity") {
      return { port: "out", data: await userActivity(call, config) };
    }
    const data =
      config.propertyType === "universal"
        ? await universalReport(call, config)
        : await ga4Report(call, config);
    return { port: "out", data };
  },
});
