// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { ANALYTICS_SCOPE, analyticsError, urlOf } from "./api";
import { GOOGLE_OAUTH2 } from "./credential";
import { credentialTypes, nodes } from "./index";
import {
  checkDuplicates,
  parsePropertyId,
  parseViewId,
  prepareDateRange,
  processFilters,
  simplifyGA4,
  simplifyUA,
} from "./request";

const signal = new AbortController().signal;
type Cred = { type: string; data: Record<string, unknown> };
const oauth: Cred = { type: "google_analytics.oauth2", data: { accessToken: "ya29.secret" } };

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? {};
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): Record<string, unknown> =>
  JSON.parse(String(call?.init.body));
const pathOf = (call: Call | undefined) => new URL(call?.url ?? "").pathname;
const searchOf = (call: Call | undefined) => new URL(call?.url ?? "").searchParams;

const definition = (): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === "google_analytics.api");
  if (!found) throw new Error("no node");
  return found;
};

const run = async (config: Record<string, unknown>, credential: Cred | null = oauth) => {
  const node = definition();
  return await node.run({
    config: node.config.parse(config),
    input: null,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

const dataOf = (result: unknown) => (result as { data: unknown }).data;

afterEach(() => mock.restoreAll());

const ga4 = { resource: "report", operation: "get", propertyType: "ga4", propertyId: "123456" };
const universal = {
  resource: "report",
  operation: "get",
  propertyType: "universal",
  viewId: "654321",
};

describe("package", () => {
  it("has one node and one credential type", () => {
    assert.deepEqual(
      nodes.map((entry) => entry.type),
      ["google_analytics.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["google_analytics.oauth2"],
    );
  });

  it("has one action for each operation", () => {
    const actions = definition().actions ?? [];
    assert.deepEqual(
      actions.map((action) => [action.config.resource, action.config.operation]),
      [
        ["report", "get"],
        ["userActivity", "search"],
      ],
    );
  });

  it("rejects an operation of another resource", () => {
    assert.throws(() => definition().config.parse({ resource: "report", operation: "search" }));
  });

  it("has the read-only scope and a refresh token", () => {
    assert.deepEqual(GOOGLE_OAUTH2.scopes, [ANALYTICS_SCOPE]);
    assert.equal(ANALYTICS_SCOPE, "https://www.googleapis.com/auth/analytics.readonly");
    assert.equal(GOOGLE_OAUTH2.authQuery?.access_type, "offline");
  });
});

describe("credential", () => {
  const credential = credentialTypes[0];

  it("hides the secrets", () => {
    assert.deepEqual(credential?.secretFields, ["clientSecret", "accessToken", "refreshToken"]);
  });

  it("checks with the Admin API and the token", async () => {
    const calls = mockFetch([{ body: {} }]);
    await credential?.test?.({ type: oauth.type, data: oauth.data } as never);
    assert.equal(
      calls[0]?.url,
      "https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=1",
    );
    assert.equal(
      (calls[0]?.init.headers as Record<string, string> | undefined)?.authorization,
      "Bearer ya29.secret",
    );
  });

  it("throws the text of Google on a 403 and never has the token", async () => {
    mockFetch([
      { status: 403, body: { error: { message: "No access", status: "PERMISSION_DENIED" } } },
    ]);
    await assert.rejects(
      async () => await credential?.test?.({ type: oauth.type, data: oauth.data } as never),
      (error: Error) =>
        /403 PERMISSION_DENIED\): No access/.test(error.message) &&
        !error.message.includes("ya29.secret"),
    );
  });

  it("needs a connected credential", async () => {
    await assert.rejects(() => run(ga4, null), /needs a Google Analytics credential/);
    await assert.rejects(
      () => run(ga4, { type: oauth.type, data: {} }),
      /not connected to an account yet/,
    );
  });
});

describe("helpers", () => {
  it("builds the url", () => {
    assert.equal(
      urlOf({
        api: "reporting",
        path: "/v4/reports:batchGet",
        query: { useResourceQuotas: "true", a: undefined },
      }),
      "https://analyticsreporting.googleapis.com/v4/reports:batchGet?useResourceQuotas=true",
    );
  });

  it("makes a clear error", () => {
    const error = analyticsError(
      429,
      { error: { message: "Quota", status: "RESOURCE_EXHAUSTED" } },
      "get the report",
    );
    assert.match(error.message, /could not get the report \(429 RESOURCE_EXHAUSTED\): Quota\./);
  });

  it("parses property and view IDs", () => {
    assert.equal(parsePropertyId("123456"), "123456");
    assert.equal(parsePropertyId("properties/123456"), "123456");
    assert.equal(
      parsePropertyId("https://analytics.google.com/analytics/web/#/p123456/reports/home"),
      "123456",
    );
    assert.throws(() => parsePropertyId("abc"));
    assert.throws(() => parsePropertyId(""));
    assert.equal(parseViewId("654321"), "654321");
    assert.equal(
      parseViewId("https://analytics.google.com/analytics/web/#/report-home/a1w2p654321"),
      "654321",
    );
    assert.throws(() => parseViewId("x"));
  });

  it("makes the date ranges", () => {
    const now = new Date(2026, 4, 20, 15, 30); // Wednesday, 20 May 2026
    assert.deepEqual(prepareDateRange("today", {}, now), [
      { startDate: "2026-05-20", endDate: "2026-05-20" },
    ]);
    assert.deepEqual(prepareDateRange("yesterday", {}, now), [
      { startDate: "2026-05-19", endDate: "2026-05-19" },
    ]);
    assert.deepEqual(prepareDateRange("last7days", {}, now), [
      { startDate: "2026-05-13", endDate: "2026-05-20" },
    ]);
    assert.deepEqual(prepareDateRange("last30days", {}, now), [
      { startDate: "2026-04-20", endDate: "2026-05-20" },
    ]);
    assert.deepEqual(prepareDateRange("lastCalendarWeek", {}, now), [
      { startDate: "2026-05-11", endDate: "2026-05-17" },
    ]);
    assert.deepEqual(prepareDateRange("lastCalendarMonth", {}, now), [
      { startDate: "2026-04-01", endDate: "2026-04-30" },
    ]);
    assert.deepEqual(
      prepareDateRange(
        "custom",
        { startDate: "2026-01-01T00:00:00.000Z", endDate: "2026-01-31" },
        now,
      ),
      [{ startDate: "2026-01-01", endDate: "2026-01-31" }],
    );
    assert.throws(
      () => prepareDateRange("custom", { startDate: "2026-02-01", endDate: "2026-01-01" }, now),
      /cannot be after/,
    );
    assert.throws(() => prepareDateRange("custom", {}, now), /custom date range/);
    assert.throws(() => prepareDateRange("never", {}, now), /not supported/);
  });

  it("finds duplicates", () => {
    assert.throws(
      () => checkDuplicates([{ name: "a" }, { name: "a" }], "name", "metrics"),
      /A metrics is specified more than once \(a\)/,
    );
  });

  it("makes filters", () => {
    const filters = processFilters(
      {
        stringFilter: [
          { listName: "country", value: "US", caseSensitive: true, matchType: "EXACT" },
        ],
        inListFilter: [
          { listName: "other", name: "customDim", values: "a, b", caseSensitive: false },
        ],
        numericFilter: [
          { listName: "date", valueType: "int64Value", value: "5", operation: "GREATER_THAN" },
        ],
      },
      "dimension",
    );
    assert.deepEqual(filters, [
      {
        filter: {
          fieldName: "country",
          stringFilter: { value: "US", caseSensitive: true, matchType: "EXACT" },
        },
      },
      {
        filter: {
          fieldName: "customDim",
          inListFilter: { values: ["a", "b"], caseSensitive: false },
        },
      },
      {
        filter: {
          fieldName: "date",
          numericFilter: { operation: "GREATER_THAN", value: { int64Value: "5" } },
        },
      },
    ]);
    assert.throws(
      () =>
        processFilters(
          { numericFilter: [{ listName: "x", valueType: "doubleValue", value: "abc" }] },
          "metric",
        ),
      /not a number/,
    );
  });

  it("simplifies a GA4 answer", () => {
    assert.deepEqual(
      simplifyGA4({
        dimensionHeaders: [{ name: "date" }],
        metricHeaders: [{ name: "totalUsers" }],
        rows: [{ dimensionValues: [{ value: "20260101" }], metricValues: [{ value: "7" }] }],
      }),
      [{ date: "20260101", totalUsers: "7" }],
    );
    assert.deepEqual(simplifyGA4({}), []);
  });

  it("simplifies a Universal Analytics answer", () => {
    const report = {
      columnHeader: {
        dimensions: ["ga:date"],
        metricHeader: { metricHeaderEntries: [{ name: "ga:users" }] },
      },
      data: { rows: [{ dimensions: ["20260101"], metrics: [{ values: ["3"] }] }] },
    };
    assert.deepEqual(simplifyUA([report, { columnHeader: {}, data: {} }]), [
      { "ga:date": "20260101", "ga:users": "3" },
    ]);
  });
});

describe("report, Google Analytics 4", () => {
  const rows = (dates: string[]) =>
    dates.map((date) => ({ dimensionValues: [{ value: date }], metricValues: [{ value: "1" }] }));
  const answer = (dates: string[], rowCount = dates.length) => ({
    body: {
      dimensionHeaders: [{ name: "date" }],
      metricHeaders: [{ name: "totalUsers" }],
      rows: rows(dates),
      rowCount,
    },
  });

  it("sends runReport with the defaults and simplifies", async () => {
    const calls = mockFetch([answer(["20260101"])]);
    const result = await run(ga4);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(
      calls[0]?.url,
      "https://analyticsdata.googleapis.com/v1beta/properties/123456:runReport",
    );
    const body = bodyOf(calls[0]);
    assert.equal(body.limit, 50);
    assert.deepEqual(body.metrics, [{ name: "totalUsers" }]);
    assert.deepEqual(body.dimensions, [{ name: "date" }]);
    const ranges = body.dateRanges as { startDate: string; endDate: string }[];
    assert.match(ranges[0]?.startDate ?? "", /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(dataOf(result), [{ date: "20260101", totalUsers: "1" }]);
  });

  it("takes the property from a URL", async () => {
    const calls = mockFetch([answer([])]);
    await run({ ...ga4, propertyId: "https://analytics.google.com/analytics/web/#/p999/reports" });
    assert.equal(pathOf(calls[0]), "/v1beta/properties/999:runReport");
  });

  it("returns the raw answer when Simplify Output is off", async () => {
    mockFetch([answer(["20260101"])]);
    const result = dataOf(await run({ ...ga4, simple: false })) as Record<string, unknown>;
    assert.equal(result.rowCount, 1);
    assert.equal(Array.isArray(result.rows), true);
  });

  it("builds metrics, dimensions, and the options of Additional Fields", async () => {
    const calls = mockFetch([answer([])]);
    await run({
      ...ga4,
      dateRange: "custom",
      startDate: "2026-01-01",
      endDate: "2026-01-31",
      limit: 10,
      simple: false,
      metricsGA4: {
        metricValues: [
          { listName: "sessions" },
          { listName: "other", name: "newUsers" },
          {
            listName: "custom",
            name: "perUser",
            expression: "eventCount/totalUsers",
            invisible: true,
          },
          { listName: "custom" },
        ],
      },
      dimensionsGA4: {
        dimensionValues: [{ listName: "country" }, { listName: "other", name: "city" }],
      },
      additionalFields: {
        currencyCode: "USD",
        keepEmptyRows: true,
        returnPropertyQuota: true,
        metricAggregations: ["TOTAL", "MAXIMUM"],
        dimensionFiltersUI: {
          filterExpressions: {
            filterExpressionType: "orGroup",
            expression: {
              stringFilter: [{ listName: "country", value: "US" }],
            },
          },
        },
        metricsFiltersUI: {
          filterExpressions: {
            filterExpressionType: "andGroup",
            expression: {
              betweenFilter: [
                { listName: "sessions", valueType: "int64Value", fromValue: "1", toValue: "9" },
              ],
              numericFilter: [
                {
                  listName: "totalUsers",
                  valueType: "doubleValue",
                  value: "2.5",
                  operation: "LESS_THAN",
                },
              ],
            },
          },
        },
        orderByUI: {
          metricOrderBy: [{ desc: true, metricName: "sessions" }],
          dimmensionOrderBy: [{ desc: false, dimensionName: "country", orderType: "NUMERIC" }],
        },
      },
    });
    assert.deepEqual(bodyOf(calls[0]), {
      dateRanges: [{ startDate: "2026-01-01", endDate: "2026-01-31" }],
      metrics: [
        { name: "sessions" },
        { name: "newUsers" },
        { name: "perUser", expression: "eventCount/totalUsers", invisible: true },
        { name: "custom_metric" },
      ],
      dimensions: [{ name: "country" }, { name: "city" }],
      currencyCode: "USD",
      dimensionFilter: {
        orGroup: {
          expressions: [
            {
              filter: {
                fieldName: "country",
                stringFilter: { value: "US", caseSensitive: true, matchType: "EXACT" },
              },
            },
          ],
        },
      },
      metricFilter: {
        andGroup: {
          expressions: [
            {
              filter: {
                fieldName: "sessions",
                betweenFilter: { fromValue: { int64Value: "1" }, toValue: { int64Value: "9" } },
              },
            },
            {
              filter: {
                fieldName: "totalUsers",
                numericFilter: { operation: "LESS_THAN", value: { doubleValue: 2.5 } },
              },
            },
          ],
        },
      },
      metricAggregations: ["TOTAL", "MAXIMUM"],
      keepEmptyRows: true,
      orderBys: [
        { desc: true, metric: { metricName: "sessions" } },
        { desc: false, dimension: { dimensionName: "country", orderType: "NUMERIC" } },
      ],
      returnPropertyQuota: true,
      limit: 10,
    });
  });

  it("refuses a duplicate metric", async () => {
    await assert.rejects(
      () =>
        run({
          ...ga4,
          metricsGA4: { metricValues: [{ listName: "sessions" }, { listName: "sessions" }] },
        }),
      /A metrics is specified more than once \(sessions\)/,
    );
  });

  it("needs a name for Other", async () => {
    await assert.rejects(
      () => run({ ...ga4, dimensionsGA4: { dimensionValues: [{ listName: "other" }] } }),
      /"name" is needed/,
    );
  });

  it("needs a property", async () => {
    await assert.rejects(() => run({ ...ga4, propertyId: "" }), /"propertyId" is needed/);
  });

  it("pages with limit and offset when Return All is on", async () => {
    const calls = mockFetch([answer(["a", "b"], 3), answer(["c"], 3)]);
    const result = await run({ ...ga4, returnAll: true });
    assert.equal(calls.length, 2);
    assert.deepEqual([bodyOf(calls[0]).limit, bodyOf(calls[0]).offset], [100000, 0]);
    assert.deepEqual([bodyOf(calls[1]).limit, bodyOf(calls[1]).offset], [100000, 2]);
    assert.deepEqual(
      (dataOf(result) as { date: string }[]).map((row) => row.date),
      ["a", "b", "c"],
    );
  });

  it("stops when a page has no rows", async () => {
    const calls = mockFetch([answer(["a"], 5), { body: { rowCount: 5 } }]);
    await run({ ...ga4, returnAll: true });
    assert.equal(calls.length, 2);
  });

  it("throws the Google error", async () => {
    mockFetch([{ status: 404, body: { error: { message: "Not found", status: "NOT_FOUND" } } }]);
    await assert.rejects(() => run(ga4), /could not get the report \(404 NOT_FOUND\): Not found/);
  });
});

describe("report, Universal Analytics", () => {
  const report = (rowsOf: string[][], nextPageToken?: string) => ({
    columnHeader: {
      dimensions: ["ga:date"],
      metricHeader: { metricHeaderEntries: [{ name: "ga:users" }] },
    },
    data: {
      rows: rowsOf.map(([date, users]) => ({ dimensions: [date], metrics: [{ values: [users] }] })),
    },
    ...(nextPageToken && { nextPageToken }),
  });

  it("sends batchGet with the defaults", async () => {
    const calls = mockFetch([{ body: { reports: [report([["20260101", "4"]])] } }]);
    const result = await run(universal);
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(calls[0]?.url, "https://analyticsreporting.googleapis.com/v4/reports:batchGet");
    const request = (bodyOf(calls[0]).reportRequests as Record<string, unknown>[])[0] ?? {};
    assert.equal(request.viewId, "654321");
    assert.equal(request.pageSize, 50);
    assert.deepEqual(request.metrics, [{ alias: "ga:users", expression: "ga:users" }]);
    assert.deepEqual(request.dimensions, [{ name: "ga:date" }]);
    assert.deepEqual(dataOf(result), [{ "ga:date": "20260101", "ga:users": "4" }]);
  });

  it("builds metrics, dimensions, filters, and options", async () => {
    const calls = mockFetch([{ body: { reports: [report([])] } }]);
    const result = await run({
      ...universal,
      dateRange: "custom",
      startDate: "2026-01-01",
      endDate: "2026-01-31",
      simple: false,
      limit: 7,
      metricsUA: {
        metricValues: [
          { listName: "ga:sessions" },
          { listName: "other", name: "ga:newUsers" },
          {
            listName: "custom",
            name: "refunds",
            expression: "ga:totalRefunds/ga:users",
            formattingType: "FLOAT",
          },
        ],
      },
      dimensionsUA: {
        dimensionValues: [{ listName: "ga:country" }, { listName: "other", name: "ga:region" }],
      },
      additionalFieldsUA: {
        useResourceQuotas: true,
        includeEmptyRows: true,
        hideTotals: true,
        hideValueRanges: true,
        dimensionFiltersUi: {
          filterValues: [{ listName: "ga:country", operator: "BEGINS_WITH", expressions: "U" }],
        },
      },
    });
    assert.equal(searchOf(calls[0]).get("useResourceQuotas"), "true");
    assert.deepEqual(bodyOf(calls[0]), {
      reportRequests: [
        {
          viewId: "654321",
          dateRanges: [{ startDate: "2026-01-01", endDate: "2026-01-31" }],
          metrics: [
            { alias: "ga:sessions", expression: "ga:sessions" },
            { alias: "ga:newUsers", expression: "ga:newUsers" },
            { alias: "refunds", expression: "ga:totalRefunds/ga:users", formattingType: "FLOAT" },
          ],
          dimensions: [{ name: "ga:country" }, { name: "ga:region" }],
          dimensionFilterClauses: [
            {
              filters: [
                { dimensionName: "ga:country", operator: "BEGINS_WITH", expressions: ["U"] },
              ],
            },
          ],
          includeEmptyRows: true,
          hideTotals: true,
          hideValueRanges: true,
          pageSize: 7,
        },
      ],
    });
    assert.equal(Array.isArray(dataOf(result)), true);
  });

  it("pages with the page token when Return All is on, and merges the raw reports", async () => {
    const calls = mockFetch([
      { body: { reports: [report([["1", "a"]], "t2")] } },
      { body: { reports: [report([["2", "b"]])] } },
    ]);
    const result = await run({ ...universal, returnAll: true, simple: false });
    assert.equal(calls.length, 2);
    const first = (bodyOf(calls[0]).reportRequests as Record<string, unknown>[])[0] ?? {};
    const second = (bodyOf(calls[1]).reportRequests as Record<string, unknown>[])[0] ?? {};
    assert.equal("pageToken" in first, false);
    assert.equal(second.pageToken, "t2");
    const merged = dataOf(result) as { data: { rows: unknown[] } }[];
    assert.equal(merged.length, 1);
    assert.equal(merged[0]?.data.rows.length, 2);
  });

  it("simplifies all pages", async () => {
    mockFetch([
      { body: { reports: [report([["1", "a"]], "t2")] } },
      { body: { reports: [report([["2", "b"]])] } },
    ]);
    const result = await run({ ...universal, returnAll: true });
    assert.deepEqual(dataOf(result), [
      { "ga:date": "1", "ga:users": "a" },
      { "ga:date": "2", "ga:users": "b" },
    ]);
  });

  it("needs a view", async () => {
    await assert.rejects(() => run({ ...universal, viewId: "" }), /"viewId" is needed/);
  });
});

describe("user activity", () => {
  const search = { resource: "userActivity", operation: "search", viewId: "654321", userId: "u-1" };

  it("sends userActivity:search with a page size", async () => {
    const calls = mockFetch([{ body: { sessions: [{ sessionId: "s1" }] } }]);
    const result = await run({ ...search, limit: 20, activityTypes: ["EVENT", "GOAL"] });
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(calls[0]?.url, "https://analyticsreporting.googleapis.com/v4/userActivity:search");
    assert.deepEqual(bodyOf(calls[0]), {
      viewId: "654321",
      user: { userId: "u-1" },
      activityTypes: ["EVENT", "GOAL"],
      pageSize: 20,
    });
    assert.deepEqual(dataOf(result), [{ sessionId: "s1" }]);
  });

  it("leaves out the activity types when there are none", async () => {
    const calls = mockFetch([{ body: {} }]);
    const result = await run(search);
    assert.deepEqual(bodyOf(calls[0]), {
      viewId: "654321",
      user: { userId: "u-1" },
      pageSize: 50,
    });
    assert.deepEqual(dataOf(result), []);
  });

  it("pages with the page token when Return All is on", async () => {
    const calls = mockFetch([
      { body: { sessions: [{ sessionId: "s1" }], nextPageToken: "n2" } },
      { body: { sessions: [{ sessionId: "s2" }] } },
    ]);
    const result = await run({ ...search, returnAll: true });
    assert.equal(calls.length, 2);
    assert.equal("pageSize" in bodyOf(calls[0]), false);
    assert.equal(bodyOf(calls[1]).pageToken, "n2");
    assert.deepEqual(dataOf(result), [{ sessionId: "s1" }, { sessionId: "s2" }]);
  });

  it("needs a user and a limit of at most 500", async () => {
    await assert.rejects(() => run({ ...search, userId: " " }), /"userId" is needed/);
    await assert.rejects(() => run({ ...search, limit: 600 }), /at most 500/);
  });
});
