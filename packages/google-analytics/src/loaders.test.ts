// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { type LoadOptionsContext, loadOptionsProblems } from "@zerodot/node-sdk";
import { nodes } from "./index";
import { ga4Dimensions, ga4Metrics, properties, uaDimensions, uaMetrics, views } from "./loaders";

type Call = { url: string; init: RequestInit };

/** Answers the calls in order. */
function mockFetch(answers: { body?: unknown; status?: number }[]) {
  const calls: Call[] = [];
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? {};
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 });
  });
  return calls;
}

const context = (config: Record<string, unknown> = {}): LoadOptionsContext => ({
  config,
  path: [],
  credential: {
    type: "google_analytics.oauth2",
    data: { accessToken: "ya29.secret" },
  } as LoadOptionsContext["credential"],
  signal: new AbortController().signal,
});

const urlOf = (call: Call | undefined) => new URL(call?.url ?? "");

afterEach(() => mock.restoreAll());

describe("load options", () => {
  it("has no problem in the node", () => {
    for (const node of nodes) assert.deepEqual(loadOptionsProblems(node), []);
  });

  it("lists the GA4 properties of all accounts, sorted, with paging", async () => {
    const calls = mockFetch([
      {
        body: {
          accountSummaries: [
            {
              displayName: "Shop",
              propertySummaries: [{ property: "properties/22", displayName: "web" }],
            },
          ],
          nextPageToken: "p2",
        },
      },
      {
        body: {
          accountSummaries: [
            {
              displayName: "Blog",
              propertySummaries: [{ property: "properties/11", displayName: "App" }],
            },
          ],
        },
      },
    ]);
    const options = await properties(context());
    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[0]).origin, "https://analyticsadmin.googleapis.com");
    assert.equal(urlOf(calls[0]).pathname, "/v1beta/accountSummaries");
    assert.equal(urlOf(calls[0]).searchParams.get("pageToken"), null);
    assert.equal(urlOf(calls[1]).searchParams.get("pageToken"), "p2");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(
      (calls[0]?.init.headers as Record<string, string> | undefined)?.authorization,
      "Bearer ya29.secret",
    );
    assert.deepEqual(options, [
      { label: "App", value: "11", description: "Blog" },
      { label: "web", value: "22", description: "Shop" },
    ]);
  });

  it("lists the Universal Analytics views", async () => {
    const calls = mockFetch([
      {
        body: {
          items: [
            { id: "2", name: "Zed", websiteUrl: "https://z.example" },
            { id: "1", name: "Alpha" },
          ],
        },
      },
    ]);
    const options = await views(context());
    assert.equal(
      urlOf(calls[0]).href,
      "https://www.googleapis.com/analytics/v3/management/accounts/~all/webproperties/~all/profiles",
    );
    assert.deepEqual(options, [
      { label: "Alpha", value: "1", description: undefined },
      { label: "Zed", value: "2", description: "https://z.example" },
    ]);
  });

  it("lists the GA4 metrics and dimensions of the property", async () => {
    const calls = mockFetch([
      {
        body: {
          metrics: [
            { apiName: "sessions", uiName: "Sessions", description: "Visits" },
            { apiName: "activeUsers", uiName: "Active users" },
          ],
        },
      },
      { body: { dimensions: [{ apiName: "city", uiName: "City", description: "The city" }] } },
    ]);
    const metrics = await ga4Metrics(context({ propertyId: "properties/123" }));
    const dimensions = await ga4Dimensions(
      context({ propertyId: "https://analytics.google.com/analytics/web/#/p123/reports" }),
    );
    assert.equal(urlOf(calls[0]).origin, "https://analyticsdata.googleapis.com");
    assert.equal(urlOf(calls[0]).pathname, "/v1beta/properties/123/metadata");
    assert.equal(urlOf(calls[0]).searchParams.get("fields"), "metrics");
    assert.equal(urlOf(calls[1]).pathname, "/v1beta/properties/123/metadata");
    assert.equal(urlOf(calls[1]).searchParams.get("fields"), "dimensions");
    assert.deepEqual(metrics, [
      { label: "Active users", value: "activeUsers", description: undefined },
      { label: "Sessions", value: "sessions", description: "Visits" },
    ]);
    assert.deepEqual(dimensions, [{ label: "City", value: "city", description: "The city" }]);
  });

  it("needs a property for the GA4 lists", async () => {
    mockFetch([]);
    await assert.rejects(() => ga4Metrics(context()), /"propertyId" is needed/);
  });

  it("lists the Universal Analytics metrics and dimensions, without deprecated ones", async () => {
    const items = [
      { id: "ga:users", attributes: { type: "METRIC", uiName: "Users", description: "d" } },
      { id: "ga:old", attributes: { type: "METRIC", uiName: "Old", status: "DEPRECATED" } },
      { id: "ga:city", attributes: { type: "DIMENSION", uiName: "City" } },
    ];
    const calls = mockFetch([{ body: { items } }, { body: { items } }]);
    const metrics = await uaMetrics(context({ viewId: "1" }));
    const dimensions = await uaDimensions(context({ viewId: "1" }));
    assert.equal(
      urlOf(calls[0]).href,
      "https://www.googleapis.com/analytics/v3/metadata/ga/columns",
    );
    assert.deepEqual(metrics, [{ label: "Users", value: "ga:users", description: "d" }]);
    assert.deepEqual(dimensions, [{ label: "City", value: "ga:city", description: undefined }]);
  });

  it("throws the Google error without the token", async () => {
    mockFetch([
      { status: 403, body: { error: { message: "No access", status: "PERMISSION_DENIED" } } },
    ]);
    await assert.rejects(
      () => properties(context()),
      (error: Error) =>
        /403 PERMISSION_DENIED\): No access/.test(error.message) && !/ya29/.test(error.message),
    );
  });

  it("needs a credential", async () => {
    await assert.rejects(
      () => views({ ...context(), credential: null }),
      /needs a Google Analytics credential/,
    );
  });
});
