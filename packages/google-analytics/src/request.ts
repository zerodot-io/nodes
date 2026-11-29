// SPDX-License-Identifier: AGPL-3.0-only
import type { AnalyticsRequest } from "./api";
import type { AnalyticsConfig } from "./config";

type Rec = Record<string, unknown>;

const isRecord = (value: unknown): value is Rec =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const records = (value: unknown): Rec[] => asList(value).filter(isRecord);
const str = (value: unknown): string => (typeof value === "string" ? value : "");

// ---------------------------------------------------------------------------------------------
// IDs

/** The ID of a GA4 property, from its URL, `properties/123`, or the bare number. */
export function parsePropertyId(input: string | undefined): string {
  const value = (input ?? "").trim();
  if (!value) throw new Error('"propertyId" is needed: the ID or the URL of the property');
  const fromUrl = /analytics\.google\.com\/analytics.*\/p(\d+)/.exec(value)?.[1];
  if (fromUrl) return fromUrl;
  const fromName = /^properties\/(\d+)$/.exec(value)?.[1];
  if (fromName) return fromName;
  if (/^\d+$/.test(value)) return value;
  throw new Error(`"${value}" is not a Google Analytics property ID or URL`);
}

/** The ID of a Universal Analytics view, from its URL or the bare number. */
export function parseViewId(input: string | undefined): string {
  const value = (input ?? "").trim();
  if (!value) throw new Error('"viewId" is needed: the ID of the view');
  const fromUrl = /analytics\.google\.com\/analytics.*p(\d+)/.exec(value)?.[1];
  if (fromUrl) return fromUrl;
  if (/^\d+$/.test(value)) return value;
  throw new Error(`"${value}" is not a Google Analytics view ID or URL`);
}

// ---------------------------------------------------------------------------------------------
// Dates

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

export type DateRange = { startDate: string; endDate: string };

/** A date as `YYYY-MM-DD`. A date with a time keeps its date part. */
function dateOf(value: string | undefined, name: string): string {
  const text = (value ?? "").trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  if (match?.[1]) return match[1];
  const parsed = new Date(text);
  if (!text || Number.isNaN(parsed.getTime())) {
    throw new Error(`"${name}" is needed for a custom date range, as a date like 2026-01-31`);
  }
  return isoDate(parsed);
}

/** The date range of a period, in local time. Weeks start on Monday. */
export function prepareDateRange(
  period: string,
  custom: { startDate?: string; endDate?: string } = {},
  now: Date = new Date(),
): DateRange[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (period) {
    case "today":
      return [{ startDate: isoDate(today), endDate: isoDate(today) }];
    case "yesterday": {
      const day = isoDate(addDays(today, -1));
      return [{ startDate: day, endDate: day }];
    }
    case "lastCalendarWeek": {
      const monday = addDays(today, -((today.getDay() + 6) % 7));
      return [{ startDate: isoDate(addDays(monday, -7)), endDate: isoDate(addDays(monday, -1)) }];
    }
    case "lastCalendarMonth": {
      const first = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const last = new Date(today.getFullYear(), today.getMonth(), 0);
      return [{ startDate: isoDate(first), endDate: isoDate(last) }];
    }
    case "last7days":
      return [{ startDate: isoDate(addDays(today, -7)), endDate: isoDate(today) }];
    case "last30days":
      return [{ startDate: isoDate(addDays(today, -30)), endDate: isoDate(today) }];
    case "custom": {
      const startDate = dateOf(custom.startDate, "startDate");
      const endDate = dateOf(custom.endDate, "endDate");
      if (startDate > endDate) {
        throw new Error(`Parameter Start: ${startDate} cannot be after End: ${endDate}`);
      }
      return [{ startDate, endDate }];
    }
    default:
      throw new Error(
        `The period '${period}' is not supported, to specify own period use 'custom' option`,
      );
  }
}

// ---------------------------------------------------------------------------------------------
// Shared helpers

/** Throws when a name is in the list more than once. */
export function checkDuplicates(items: Rec[], key: string, type: string): void {
  const names = items.map((item) => String(item[key]));
  const duplicates = [...new Set(names.filter((name, i) => names.indexOf(name) !== i))];
  if (duplicates.length > 0) {
    throw new Error(`A ${type} is specified more than once (${duplicates.join(", ")})`);
  }
}

/** The API name of a list entry. "other" (and "custom") use the free name field. */
function nameOf(item: Rec, kind: string): string {
  const listName = str(item.listName);
  if (listName === "other") {
    const name = str(item.name).trim();
    if (!name) throw new Error(`"name" is needed when the ${kind} is "Other"`);
    return name;
  }
  return listName;
}

// ---------------------------------------------------------------------------------------------
// Google Analytics 4

type ValueOf = (type: string, value: unknown) => Rec;

/** A number for a filter. `doubleValue` is a JSON number, `int64Value` stays a string. */
const numberValue: ValueOf = (type, value) => {
  const text = str(value).trim();
  if (type === "doubleValue") {
    const number = Number(text);
    if (text === "" || !Number.isFinite(number)) throw new Error(`"${text}" is not a number`);
    return { doubleValue: number };
  }
  if (!/^-?\d+$/.test(text)) throw new Error(`"${text}" is not an integer`);
  return { int64Value: text };
};

/** One filter entry, with the field name and the kind of filter. */
function fieldOf(item: Rec, kind: string): string {
  const listName = str(item.listName);
  if (listName === "other" || listName === "custom") {
    const name = str(item.name).trim();
    if (!name) throw new Error(`"name" is needed when the ${kind} is "${listName}"`);
    return name;
  }
  return listName;
}

type FilterSource = "dimension" | "metric";

/** The filter entries of a group, in the form of the API. */
export function processFilters(expression: Rec, source: FilterSource): Rec[] {
  const out: Rec[] = [];
  for (const item of records(expression.stringFilter)) {
    out.push({
      filter: {
        fieldName: fieldOf(item, source),
        stringFilter: {
          value: str(item.value),
          caseSensitive: item.caseSensitive,
          matchType: item.matchType,
        },
      },
    });
  }
  for (const item of records(expression.inListFilter)) {
    out.push({
      filter: {
        fieldName: fieldOf(item, source),
        inListFilter: {
          values: str(item.values)
            .split(",")
            .map((value) => value.trim())
            .filter((value) => value !== ""),
          caseSensitive: item.caseSensitive,
        },
      },
    });
  }
  for (const item of records(expression.betweenFilter)) {
    const type = str(item.valueType);
    out.push({
      filter: {
        fieldName: fieldOf(item, source),
        betweenFilter: {
          fromValue: numberValue(type, item.fromValue),
          toValue: numberValue(type, item.toValue),
        },
      },
    });
  }
  for (const item of records(expression.numericFilter)) {
    out.push({
      filter: {
        fieldName: fieldOf(item, source),
        numericFilter: {
          operation: item.operation,
          value: numberValue(str(item.valueType), item.value),
        },
      },
    });
  }
  return out;
}

/** A filter group: `{ andGroup: { expressions } }`. Empty gives undefined. */
function filterGroup(ui: unknown, source: FilterSource): Rec | undefined {
  const group = isRecord(ui) && isRecord(ui.filterExpressions) ? ui.filterExpressions : undefined;
  if (!group || !isRecord(group.expression)) return undefined;
  const expressions = processFilters(group.expression, source);
  if (expressions.length === 0) return undefined;
  return { [str(group.filterExpressionType) || "andGroup"]: { expressions } };
}

function ga4Metrics(collection: unknown): Rec[] {
  const metrics = records(isRecord(collection) ? collection.metricValues : []).map(
    (metric): Rec => {
      switch (metric.listName) {
        case "other":
          return { name: nameOf(metric, "metric") };
        case "custom": {
          const out: Rec = { name: str(metric.name).trim() || "custom_metric" };
          if (str(metric.expression) !== "") out.expression = metric.expression;
          if (metric.invisible === true) out.invisible = true;
          return out;
        }
        default:
          return { name: metric.listName };
      }
    },
  );
  checkDuplicates(metrics, "name", "metrics");
  return metrics;
}

function ga4Dimensions(collection: unknown): Rec[] {
  const dimensions = records(isRecord(collection) ? collection.dimensionValues : []).map(
    (dimension): Rec => ({ name: nameOf(dimension, "dimension") }),
  );
  checkDuplicates(dimensions, "name", "dimensions");
  return dimensions;
}

function orderBys(ui: unknown): Rec[] {
  if (!isRecord(ui)) return [];
  return [
    ...records(ui.metricOrderBy).map(
      (order): Rec => ({ desc: order.desc, metric: { metricName: order.metricName } }),
    ),
    ...records(ui.dimmensionOrderBy).map(
      (order): Rec => ({
        desc: order.desc,
        dimension: { dimensionName: order.dimensionName, orderType: order.orderType },
      }),
    ),
  ];
}

/** The body of `runReport`, without `limit` and `offset`. */
export function ga4Body(config: AnalyticsConfig, dateRanges: DateRange[]): Rec {
  const fields = config.additionalFields;
  const body: Rec = { dateRanges };

  const metrics = ga4Metrics(config.metricsGA4);
  if (metrics.length > 0) body.metrics = metrics;
  const dimensions = ga4Dimensions(config.dimensionsGA4);
  if (dimensions.length > 0) body.dimensions = dimensions;

  if (fields.currencyCode) body.currencyCode = fields.currencyCode;
  const dimensionFilter = filterGroup(fields.dimensionFiltersUI, "dimension");
  if (dimensionFilter) body.dimensionFilter = dimensionFilter;
  const metricFilter = filterGroup(fields.metricsFiltersUI, "metric");
  if (metricFilter) body.metricFilter = metricFilter;
  if (fields.metricAggregations.length > 0) body.metricAggregations = fields.metricAggregations;
  if (fields.keepEmptyRows) body.keepEmptyRows = true;
  const order = orderBys(fields.orderByUI);
  if (order.length > 0) body.orderBys = order;
  if (fields.returnPropertyQuota) body.returnPropertyQuota = true;
  return body;
}

export const runReportRequest = (propertyId: string, body: Rec): AnalyticsRequest => ({
  api: "data",
  method: "POST",
  path: `/v1beta/properties/${encodeURIComponent(propertyId)}:runReport`,
  body,
  action: "get the report",
});

/** The rows of a `runReport` answer as flat objects: dimension and metric names are the keys. */
export function simplifyGA4(response: unknown): Rec[] {
  if (!isRecord(response) || !Array.isArray(response.rows)) return [];
  const dimensionNames = records(response.dimensionHeaders).map((header) => str(header.name));
  const metricNames = records(response.metricHeaders).map((header) => str(header.name));
  const out: Rec[] = [];
  for (const row of records(response.rows)) {
    const dimensionValues = records(row.dimensionValues);
    const metricValues = records(row.metricValues);
    const item: Rec = {};
    dimensionNames.forEach((name, index) => {
      item[name] = dimensionValues[index]?.value;
    });
    metricNames.forEach((name, index) => {
      item[name] = metricValues[index]?.value;
    });
    out.push(item);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Universal Analytics

function uaMetrics(collection: unknown): Rec[] {
  const metrics = records(isRecord(collection) ? collection.metricValues : []).map(
    (metric): Rec => {
      switch (metric.listName) {
        case "other": {
          const name = nameOf(metric, "metric");
          return { alias: name, expression: name };
        }
        case "custom":
          return {
            alias: str(metric.name).trim() || "custom_metric",
            expression: metric.expression,
            formattingType: metric.formattingType,
          };
        default:
          return { alias: metric.listName, expression: metric.listName };
      }
    },
  );
  checkDuplicates(metrics, "alias", "metrics");
  return metrics;
}

/** The body of one report request of `reports:batchGet`, without `pageSize` and `pageToken`. */
export function uaBody(config: AnalyticsConfig, dateRanges: DateRange[]): Rec {
  const fields = config.additionalFieldsUA;
  const body: Rec = { viewId: parseViewId(config.viewId), dateRanges };

  const metrics = uaMetrics(config.metricsUA);
  if (metrics.length > 0) body.metrics = metrics;

  const dimensions = records(
    isRecord(config.dimensionsUA) ? config.dimensionsUA.dimensionValues : [],
  ).map((dimension): Rec => ({ name: nameOf(dimension, "dimension") }));
  checkDuplicates(dimensions, "name", "dimensions");
  if (dimensions.length > 0) body.dimensions = dimensions;

  const filters = records(fields.dimensionFiltersUi?.filterValues).map(
    (filter): Rec => ({
      dimensionName: nameOf(filter, "dimension"),
      operator: filter.operator,
      expressions: [filter.expressions],
    }),
  );
  if (filters.length > 0) body.dimensionFilterClauses = [{ filters }];

  if (fields.includeEmptyRows) body.includeEmptyRows = true;
  if (fields.hideTotals) body.hideTotals = true;
  if (fields.hideValueRanges) body.hideValueRanges = true;
  return body;
}

export const batchGetRequest = (
  reportRequest: Rec,
  useResourceQuotas: boolean,
): AnalyticsRequest => ({
  api: "reporting",
  method: "POST",
  path: "/v4/reports:batchGet",
  query: { useResourceQuotas: useResourceQuotas ? "true" : undefined },
  body: { reportRequests: [reportRequest] },
  action: "get the report",
});

/** The rows of the reports as flat objects. A report with no rows gives nothing. */
export function simplifyUA(reports: unknown[]): Rec[] {
  const out: Rec[] = [];
  for (const report of records(reports)) {
    const header = isRecord(report.columnHeader) ? report.columnHeader : {};
    const data = isRecord(report.data) ? report.data : {};
    if (!Array.isArray(data.rows)) continue;
    const dimensions = asList(header.dimensions).map(str);
    const metricHeader = isRecord(header.metricHeader) ? header.metricHeader : {};
    const metrics = records(metricHeader.metricHeaderEntries).map((entry) => str(entry.name));
    for (const row of records(data.rows)) {
      const item: Rec = {};
      const rowDimensions = asList(row.dimensions);
      dimensions.forEach((name, index) => {
        item[name] = rowDimensions[index];
      });
      const firstMetrics = records(row.metrics)[0];
      const values = asList(firstMetrics?.values);
      metrics.forEach((name, index) => {
        item[name] = values[index];
      });
      out.push(item);
    }
  }
  return out;
}

/** One report with the rows of all the reports. */
export function mergeUA(reports: unknown[]): Rec[] {
  const list = records(reports);
  const first = list[0];
  if (!first) return [];
  const data = isRecord(first.data) ? first.data : {};
  const rows = list.flatMap((report) => (isRecord(report.data) ? asList(report.data.rows) : []));
  return [{ columnHeader: first.columnHeader, data: { ...data, rows } }];
}

// ---------------------------------------------------------------------------------------------
// User activity

export function userActivityBody(config: AnalyticsConfig): Rec {
  const userId = (config.userId ?? "").trim();
  if (!userId) throw new Error('"userId" is needed to search user activity');
  const body: Rec = { viewId: parseViewId(config.viewId), user: { userId } };
  if (config.activityTypes.length > 0) body.activityTypes = config.activityTypes;
  return body;
}

export const userActivityRequest = (body: Rec): AnalyticsRequest => ({
  api: "reporting",
  method: "POST",
  path: "/v4/userActivity:search",
  body,
  action: "search the user activity",
});
