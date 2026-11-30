// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  callUmami,
  callUmamiList,
  forgetTokens,
  UmamiError,
  umamiAccess,
  umamiErrorOf,
} from "./api";
import { ENDPOINTS, fieldsOf, RESOURCES, umamiConfig } from "./config";
import { credentialTypes, nodes } from "./index";
import { buildRequest, DEFAULT_USER_AGENT } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
type Cred = { type: string; data: Record<string, unknown> };
const cloud: Cred = { type: "umami.account", data: { mode: "cloud", apiKey: "cloud-key" } };
const selfKey: Cred = {
  type: "umami.account",
  data: { mode: "selfHosted", baseUrl: "https://umami.example.com/", apiKey: "umami_key" },
};
const selfLogin: Cred = {
  type: "umami.account",
  data: {
    mode: "selfHosted",
    baseUrl: "https://umami.example.com",
    username: "admin",
    password: "pw",
  },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; headers?: Record<string, string>; text?: string };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const text = answer.text ?? JSON.stringify(answer.body ?? {});
    return new Response(answer.status === 204 ? null : text, {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const run = async (config: Record<string, unknown>, credential: Cred = cloud) => {
  const definition = def("umami.api");
  return await definition.run({
    config: definition.config.parse(config),
    input: null,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

const headersOf = (call: Call | undefined): Record<string, string> =>
  (call?.init.headers ?? {}) as Record<string, string>;

beforeEach(() => forgetTokens());
afterEach(() => mock.restoreAll());

const IDS = {
  websiteId: "w1",
  userId: "u1",
  teamId: "t1",
  sessionId: "s1",
  eventId: "e1",
  funnelId: "f1",
  goalId: "g1",
  segmentId: "sg1",
  annotationId: "a1",
  issueId: "i1",
  replayId: "r1",
  linkId: "l1",
  pixelId: "p1",
  keyId: "k1",
};
const W = "/websites/w1";
const ERR = "&status=unresolved";

type Row = [
  resource: string,
  operation: string,
  config: Record<string, unknown>,
  request: string,
  body?: unknown,
];

/** The request of every operation: method, path with query, and body. */
const ROWS: Row[] = [
  // website
  [
    "website",
    "getAll",
    { search: "a", orderBy: "name", sortDescending: true, includeTeams: true },
    "GET /websites?search=a&orderBy=name&sortDescending=true&includeTeams=true&page=1&pageSize=50",
  ],
  ["website", "get", {}, `GET ${W}`],
  [
    "website",
    "create",
    { name: "Site", domain: "example.com", shareId: "sh", teamId: "t9" },
    "POST /websites",
    { name: "Site", domain: "example.com", shareId: "sh", teamId: "t9" },
  ],
  [
    "website",
    "update",
    { name: "New", domain: "b.com", replayConfig: '{"replayEnabled":true}' },
    `POST ${W}`,
    { name: "New", domain: "b.com", replayConfig: { replayEnabled: true } },
  ],
  ["website", "delete", {}, `DELETE ${W}`],
  ["website", "reset", {}, `POST ${W}/reset`],
  ["website", "transfer", { userId: "u2" }, `POST ${W}/transfer`, { userId: "u2", teamId: "t1" }],
  [
    "website",
    "getCharts",
    { ids: "a,b", dateRange: { startAt: 1, endAt: 2 } },
    "GET /websites/charts?startAt=1&endAt=2&ids=a%2Cb",
  ],
  ["website", "getDateRange", {}, `GET ${W}/daterange`],
  ["website", "getValues", { type: "path", search: "x" }, `GET ${W}/values?type=path&search=x`],
  ["website", "export", {}, `GET ${W}/export`],
  // stats
  ["stats", "getStats", {}, `GET ${W}/stats`],
  ["stats", "getPageviews", { dateRange: { unit: "day" } }, `GET ${W}/pageviews?unit=day`],
  [
    "stats",
    "getMetrics",
    { type: "path", offset: 5, search: "a" },
    `GET ${W}/metrics?type=path&limit=50&offset=5&search=a`,
  ],
  [
    "stats",
    "getExpandedMetrics",
    { type: "browser" },
    `GET ${W}/metrics/expanded?type=browser&limit=50`,
  ],
  ["stats", "getBreakdown", { fields: "path,browser" }, `GET ${W}/breakdown?fields=path%2Cbrowser`],
  ["stats", "getUtmMetrics", { type: "utmSource" }, `GET ${W}/utm/metrics?type=utmSource`],
  ["stats", "getActive", {}, `GET ${W}/active`],
  // event
  ["event", "getAll", { search: "signup" }, `GET ${W}/events?search=signup&page=1&pageSize=50`],
  ["event", "getSeries", {}, `GET ${W}/events/series?limit=50`],
  ["event", "getStats", {}, `GET ${W}/events/stats`],
  // event data
  ["eventData", "getAll", {}, `GET ${W}/event-data?page=1&pageSize=50`],
  ["eventData", "get", {}, `GET ${W}/event-data/e1`],
  ["eventData", "getEvents", {}, `GET ${W}/event-data/events`],
  ["eventData", "getFields", { eventName: "buy" }, `GET ${W}/event-data/fields?eventName=buy`],
  ["eventData", "getProperties", {}, `GET ${W}/event-data/properties`],
  ["eventData", "getStats", {}, `GET ${W}/event-data/stats`],
  [
    "eventData",
    "getValues",
    { eventName: "buy", propertyName: "plan", dataType: "string" },
    `GET ${W}/event-data/values?eventName=buy&propertyName=plan&dataType=string`,
  ],
  [
    "eventData",
    "getPivot",
    { eventName: "buy" },
    `GET ${W}/event-data-pivot?eventName=buy&page=1&pageSize=50`,
  ],
  [
    "eventData",
    "getArraySeries",
    { eventName: "buy", propertyName: "tags" },
    `GET ${W}/event-data-pivot/array-series?eventName=buy&propertyName=tags`,
  ],
  [
    "eventData",
    "getDateSeries",
    { eventName: "buy", propertyName: "when" },
    `GET ${W}/event-data-pivot/date-series?eventName=buy&propertyName=when`,
  ],
  [
    "eventData",
    "getNumericSeries",
    { eventName: "buy", propertyName: "price", metric: "sum" },
    `GET ${W}/event-data-pivot/numeric-series?eventName=buy&propertyName=price&metric=sum`,
  ],
  [
    "eventData",
    "getNumericStats",
    { eventName: "buy", propertyName: "price" },
    `GET ${W}/event-data-pivot/numeric-stats?eventName=buy&propertyName=price`,
  ],
  [
    "eventData",
    "getPropertySeries",
    { eventName: "buy", propertyName: "plan" },
    `GET ${W}/event-data-pivot/property-series?eventName=buy&propertyName=plan`,
  ],
  // session
  ["session", "getAll", { search: "chrome" }, `GET ${W}/sessions?search=chrome&page=1&pageSize=50`],
  ["session", "get", {}, `GET ${W}/sessions/s1`],
  ["session", "delete", {}, `DELETE ${W}/sessions/s1`],
  ["session", "getStats", {}, `GET ${W}/sessions/stats`],
  ["session", "getWeekly", {}, `GET ${W}/sessions/weekly`],
  [
    "session",
    "getActivity",
    { dateRange: { startAt: 1 }, filters: { distinctId: "d1" } },
    `GET ${W}/sessions/s1/activity?startAt=1&distinctId=d1`,
  ],
  ["session", "getProperties", {}, `GET ${W}/sessions/s1/properties`],
  ["session", "getReplays", {}, `GET ${W}/sessions/s1/replays?page=1&pageSize=50`],
  // session data
  [
    "sessionData",
    "getPivot",
    { propertyName: "plan" },
    `GET ${W}/session-data-pivot?propertyName=plan&page=1&pageSize=50`,
  ],
  [
    "sessionData",
    "getArraySeries",
    { propertyName: "tags" },
    `GET ${W}/session-data/array-series?propertyName=tags`,
  ],
  [
    "sessionData",
    "getDateSeries",
    { propertyName: "when" },
    `GET ${W}/session-data/date-series?propertyName=when`,
  ],
  [
    "sessionData",
    "getNumericSeries",
    { propertyName: "age", metric: "avg" },
    `GET ${W}/session-data/numeric-series?propertyName=age&metric=avg`,
  ],
  [
    "sessionData",
    "getNumericStats",
    { propertyName: "age" },
    `GET ${W}/session-data/numeric-stats?propertyName=age`,
  ],
  [
    "sessionData",
    "getProperties",
    { propertyName: "age" },
    `GET ${W}/session-data/properties?propertyName=age`,
  ],
  [
    "sessionData",
    "getPropertySeries",
    { propertyName: "plan" },
    `GET ${W}/session-data/property-series?propertyName=plan`,
  ],
  [
    "sessionData",
    "getStats",
    { propertyName: "plan" },
    `GET ${W}/session-data/stats?propertyName=plan`,
  ],
  [
    "sessionData",
    "getValues",
    { propertyName: "plan", dataType: "string" },
    `GET ${W}/session-data/values?propertyName=plan&dataType=string`,
  ],
  // report
  [
    "report",
    "getFunnel",
    { window: 60, steps: '[{"type":"path","value":"/"}]' },
    `GET ${W}/funnels/stats?window=60&steps=%5B%7B%22type%22%3A%22path%22%2C%22value%22%3A%22%2F%22%7D%5D`,
  ],
  [
    "report",
    "getGoal",
    { type: "event", value: "signup" },
    `GET ${W}/goals/stats?type=event&value=signup`,
  ],
  [
    "report",
    "getJourney",
    { journeySteps: 5, startStep: "/", endStep: "/buy" },
    `GET ${W}/journeys?steps=5&startStep=%2F&endStep=%2Fbuy`,
  ],
  ["report", "getRetention", {}, `GET ${W}/retention`],
  [
    "report",
    "getAttribution",
    { model: "firstClick", type: "path", step: "/buy", currency: "USD" },
    `GET ${W}/attribution?model=firstClick&type=path&step=%2Fbuy&currency=USD`,
  ],
  ["report", "getRevenueChart", { currency: "USD" }, `GET ${W}/revenue/chart?currency=USD`],
  [
    "report",
    "getRevenueMetrics",
    { type: "country", currency: "USD" },
    `GET ${W}/revenue/metrics?type=country&currency=USD`,
  ],
  [
    "report",
    "getRevenueSessions",
    { currency: "USD" },
    `GET ${W}/revenue/sessions?currency=USD&page=1&pageSize=50`,
  ],
  ["report", "getRevenueStats", { currency: "USD" }, `GET ${W}/revenue/stats?currency=USD`],
  ["report", "getPerformanceChart", { metric: "lcp" }, `GET ${W}/performance/chart?metric=lcp`],
  [
    "report",
    "getPerformanceMetrics",
    { metric: "lcp", type: "path" },
    `GET ${W}/performance/metrics?metric=lcp&type=path&limit=50`,
  ],
  ["report", "getPerformanceStats", {}, `GET ${W}/performance/stats`],
  [
    "report",
    "getHeatmap",
    { urlPath: "/", mode: "click" },
    `GET ${W}/heatmaps?urlPath=%2F&mode=click`,
  ],
  // funnel
  ["funnel", "getAll", {}, `GET ${W}/funnels?page=1&pageSize=50`],
  ["funnel", "get", {}, `GET ${W}/funnels/f1`],
  [
    "funnel",
    "create",
    { name: "F", description: "d", steps: '[{"type":"path","value":"/"}]', window: 30 },
    `POST ${W}/funnels`,
    {
      name: "F",
      description: "d",
      parameters: { steps: [{ type: "path", value: "/" }], window: 30 },
    },
  ],
  [
    "funnel",
    "update",
    { name: "F2", steps: "[]", window: 10 },
    `POST ${W}/funnels/f1`,
    { name: "F2", parameters: { steps: [], window: 10 } },
  ],
  ["funnel", "delete", {}, `DELETE ${W}/funnels/f1`],
  ["funnel", "getStats", {}, `GET ${W}/funnels/f1/stats`],
  ["funnel", "getBreakdown", { field: "browser" }, `GET ${W}/funnels/f1/breakdown?field=browser`],
  ["funnel", "getChart", {}, `GET ${W}/funnels/f1/chart`],
  ["funnel", "getTimes", {}, `GET ${W}/funnels/f1/times`],
  // goal
  ["goal", "getAll", {}, `GET ${W}/goals?page=1&pageSize=50`],
  ["goal", "get", {}, `GET ${W}/goals/g1`],
  [
    "goal",
    "create",
    { name: "G", type: "event", value: "buy" },
    `POST ${W}/goals`,
    { name: "G", parameters: { type: "event", value: "buy" } },
  ],
  [
    "goal",
    "update",
    { name: "G2", description: "x", type: "path", value: "/ok" },
    `POST ${W}/goals/g1`,
    { name: "G2", description: "x", parameters: { type: "path", value: "/ok" } },
  ],
  ["goal", "delete", {}, `DELETE ${W}/goals/g1`],
  ["goal", "getStats", {}, `GET ${W}/goals/g1/stats`],
  ["goal", "getBreakdown", { field: "country" }, `GET ${W}/goals/g1/breakdown?field=country`],
  ["goal", "getChart", {}, `GET ${W}/goals/g1/chart`],
  ["goal", "getSummary", {}, `GET ${W}/goals/g1/summary`],
  // segment
  [
    "segment",
    "getAll",
    { type: "segment", search: "x" },
    `GET ${W}/segments?type=segment&search=x`,
  ],
  ["segment", "get", {}, `GET ${W}/segments/sg1`],
  [
    "segment",
    "create",
    { name: "S", type: "cohort", parameters: '{"filters":[]}' },
    `POST ${W}/segments`,
    { name: "S", type: "cohort", parameters: { filters: [] } },
  ],
  [
    "segment",
    "update",
    { name: "S2", type: "segment", parameters: "{}" },
    `POST ${W}/segments/sg1`,
    { name: "S2", type: "segment", parameters: {} },
  ],
  ["segment", "delete", {}, `DELETE ${W}/segments/sg1`],
  // annotation
  [
    "annotation",
    "getAll",
    { search: "n", dateRange: { endAt: 9 } },
    `GET ${W}/annotations?endAt=9&search=n&page=1&pageSize=50`,
  ],
  ["annotation", "get", {}, `GET ${W}/annotations/a1`],
  [
    "annotation",
    "create",
    { date: "2026-01-01", note: "Launch", allDay: true },
    `POST ${W}/annotations`,
    { date: "2026-01-01", note: "Launch", allDay: true },
  ],
  [
    "annotation",
    "update",
    { date: "2026-01-02", note: "Moved" },
    `POST ${W}/annotations/a1`,
    { date: "2026-01-02", note: "Moved" },
  ],
  ["annotation", "delete", {}, `DELETE ${W}/annotations/a1`],
  // error
  [
    "error",
    "getAll",
    { status: "unresolved", release: "1.0" },
    `GET ${W}/errors?status=unresolved&release=1.0&page=1&pageSize=50`,
  ],
  ["error", "get", { status: "unresolved" }, `GET ${W}/errors/i1?${ERR.slice(1)}`],
  ["error", "update", { status: "resolved" }, `PATCH ${W}/errors/i1`, { status: "resolved" }],
  ["error", "getStats", { environment: "prod" }, `GET ${W}/errors/stats?environment=prod`],
  ["error", "getValues", { type: "release" }, `GET ${W}/errors/values?type=release`],
  [
    "error",
    "getEvents",
    { urlPath: "/a" },
    `GET ${W}/errors/i1/events?urlPath=%2Fa&page=1&pageSize=50`,
  ],
  ["error", "getEvent", {}, `GET ${W}/errors/i1/events/e1`],
  [
    "error",
    "getIssueValues",
    { type: "browser", value: "chr" },
    `GET ${W}/errors/i1/values?type=browser&value=chr`,
  ],
  // replay
  [
    "replay",
    "getAll",
    { minDuration: 5, search: "q" },
    `GET ${W}/replays?minDuration=5&search=q&page=1&pageSize=50`,
  ],
  ["replay", "get", {}, `GET ${W}/replays/r1`],
  ["replay", "getSaved", {}, `GET ${W}/replays/saved?page=1&pageSize=50`],
  ["replay", "isSaved", {}, `GET ${W}/replays/saved/r1`],
  [
    "replay",
    "save",
    { isSaved: true, name: "Bug" },
    `POST ${W}/replays/saved/r1`,
    { isSaved: true, name: "Bug" },
  ],
  ["replay", "getRecorder", {}, `GET ${W}/recorder`],
  // link
  [
    "link",
    "getAll",
    { search: "a", orderBy: "name" },
    "GET /links?search=a&orderBy=name&page=1&pageSize=50",
  ],
  ["link", "get", {}, "GET /links/l1"],
  [
    "link",
    "create",
    { name: "L", slug: "go", url: "https://a.com", teamId: "t1" },
    "POST /links",
    { name: "L", slug: "go", url: "https://a.com", teamId: "t1" },
  ],
  [
    "link",
    "update",
    { name: "L2", slug: "go2", url: "https://b.com" },
    "POST /links/l1",
    { name: "L2", slug: "go2", url: "https://b.com" },
  ],
  ["link", "delete", {}, "DELETE /links/l1"],
  ["link", "getCharts", { ids: "l1,l2" }, "GET /links/charts?ids=l1%2Cl2"],
  // pixel
  ["pixel", "getAll", {}, "GET /pixels?page=1&pageSize=50"],
  ["pixel", "get", {}, "GET /pixels/p1"],
  [
    "pixel",
    "create",
    { name: "P", slug: "px" },
    "POST /pixels",
    { name: "P", slug: "px", teamId: "t1" },
  ],
  ["pixel", "update", { name: "P2" }, "POST /pixels/p1", { name: "P2" }],
  ["pixel", "delete", {}, "DELETE /pixels/p1"],
  ["pixel", "getCharts", { ids: "p1" }, "GET /pixels/charts?ids=p1"],
  // realtime
  [
    "realtime",
    "get",
    { filters: { country: "US" }, dateRange: { timezone: "UTC" } },
    "GET /realtime/w1?timezone=UTC&country=US",
  ],
  // user
  ["user", "get", {}, "GET /users/u1"],
  [
    "user",
    "create",
    { username: "bob", password: "pw", role: "user", id: "x1" },
    "POST /users",
    { username: "bob", password: "pw", role: "user", id: "x1" },
  ],
  [
    "user",
    "update",
    { username: "bob2", role: "admin" },
    "POST /users/u1",
    { username: "bob2", role: "admin" },
  ],
  ["user", "delete", {}, "DELETE /users/u1"],
  ["user", "getTeams", {}, "GET /users/u1/teams?page=1&pageSize=50"],
  [
    "user",
    "getWebsites",
    { includeTeams: true },
    "GET /users/u1/websites?includeTeams=true&page=1&pageSize=50",
  ],
  // team
  ["team", "getAll", {}, "GET /teams?page=1&pageSize=50"],
  ["team", "get", {}, "GET /teams/t1"],
  ["team", "create", { name: "T", ownerId: "u1" }, "POST /teams", { name: "T", ownerId: "u1" }],
  [
    "team",
    "update",
    { name: "T2", accessCode: "ac" },
    "POST /teams/t1",
    { name: "T2", accessCode: "ac" },
  ],
  ["team", "delete", {}, "DELETE /teams/t1"],
  ["team", "join", { accessCode: "ac" }, "POST /teams/join", { accessCode: "ac" }],
  ["team", "getUsers", { search: "b" }, "GET /teams/t1/users?search=b&page=1&pageSize=50"],
  ["team", "getUser", {}, "GET /teams/t1/users/u1"],
  [
    "team",
    "addUser",
    { userId: "u5", role: "team-member" },
    "POST /teams/t1/users",
    { userId: "u5", role: "team-member" },
  ],
  [
    "team",
    "updateUser",
    { role: "team-manager" },
    "POST /teams/t1/users/u1",
    { role: "team-manager" },
  ],
  ["team", "removeUser", {}, "DELETE /teams/t1/users/u1"],
  ["team", "getWebsites", {}, "GET /teams/t1/websites?page=1&pageSize=50"],
  ["team", "getLinks", {}, "GET /teams/t1/links?page=1&pageSize=50"],
  ["team", "getPixels", {}, "GET /teams/t1/pixels?page=1&pageSize=50"],
  // me
  ["me", "get", {}, "GET /me"],
  ["me", "getTeams", {}, "GET /me/teams?page=1&pageSize=50"],
  [
    "me",
    "getWebsites",
    { includeTeams: true },
    "GET /me/websites?includeTeams=true&page=1&pageSize=50",
  ],
  ["me", "getApiKeys", {}, "GET /me/api-keys"],
  ["me", "createApiKey", { name: "CI" }, "POST /me/api-keys", { name: "CI" }],
  ["me", "deleteApiKey", {}, "DELETE /me/api-keys/k1"],
  [
    "me",
    "updatePassword",
    { currentPassword: "a", newPassword: "b" },
    "POST /me/password",
    { currentPassword: "a", newPassword: "b" },
  ],
];

const SEND_ROWS: Row[] = [
  [
    "send",
    "pageview",
    {
      website: "w1",
      url: "/home",
      title: "Home",
      referrer: "https://g.com",
      hostname: "a.com",
      language: "en-US",
      screen: "1x1",
      tag: "t",
      id: "d1",
    },
    "POST /send",
    {
      type: "event",
      payload: {
        website: "w1",
        hostname: "a.com",
        language: "en-US",
        screen: "1x1",
        url: "/home",
        referrer: "https://g.com",
        title: "Home",
        tag: "t",
        id: "d1",
      },
    },
  ],
  [
    "send",
    "event",
    { website: "w1", name: "signup", url: "/x", data: '{"plan":"pro"}' },
    "POST /send",
    { type: "event", payload: { website: "w1", url: "/x", name: "signup", data: { plan: "pro" } } },
  ],
  [
    "send",
    "identify",
    { website: "w1", id: "d1", data: '{"a":1}' },
    "POST /send",
    { type: "identify", payload: { website: "w1", id: "d1", data: { a: 1 } } },
  ],
  [
    "send",
    "batch",
    { body: '[{"type":"event","payload":{"website":"w1","url":"/"}}]' },
    "POST /batch",
    [{ type: "event", payload: { website: "w1", url: "/" } }],
  ],
  [
    "send",
    "record",
    { body: '{"type":"replay","payload":{"website":"w1","events":[]}}' },
    "POST /record",
    { type: "replay", payload: { website: "w1", events: [] } },
  ],
];

describe("umami config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(umamiConfig.safeParse({ resource: "team", operation: "getStats" }).success, false);
    assert.equal(umamiConfig.safeParse({ resource: "stats", operation: "getStats" }).success, true);
  });

  it("has the node and the credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["umami.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["umami.account"],
    );
  });

  it("has a test row for every operation", () => {
    const tested = new Set([...ROWS, ...SEND_ROWS].map((row) => `${row[0]}.${row[1]}`));
    const all = RESOURCES.flatMap((resource) =>
      Object.keys(ENDPOINTS[resource]).map((operation) => `${resource}.${operation}`),
    );
    assert.deepEqual([...tested].sort(), all.sort());
    assert.equal(all.length, ROWS.length + SEND_ROWS.length);
  });

  it("has a form field for every field that an operation uses", () => {
    const shape = Object.keys(umamiConfig.def.shape);
    for (const resource of RESOURCES) {
      for (const endpoint of Object.values(ENDPOINTS[resource])) {
        for (const key of fieldsOf(endpoint)) assert.ok(shape.includes(key), `no field ${key}`);
      }
    }
  });
});

describe("umami credential", () => {
  it("needs the right type and the right fields", () => {
    assert.throws(() => umamiAccess(null), /needs an Umami credential/);
    assert.throws(() => umamiAccess({ type: "x", data: {} }), /needs an Umami credential/);
    assert.throws(() => umamiAccess({ type: "umami.account", data: { mode: "cloud" } }), /apiKey/);
    assert.throws(
      () => umamiAccess({ type: "umami.account", data: { mode: "selfHosted" } }),
      /baseUrl/,
    );
    assert.throws(
      () =>
        umamiAccess({
          type: "umami.account",
          data: { mode: "selfHosted", baseUrl: "https://a.com" },
        }),
      /apiKey.*username/,
    );
    assert.throws(
      () =>
        umamiAccess({
          type: "umami.account",
          data: { mode: "selfHosted", baseUrl: "ftp://a.com", apiKey: "k" },
        }),
      /http/,
    );
    assert.deepEqual(umamiAccess(selfKey), {
      mode: "selfHosted",
      baseUrl: "https://umami.example.com",
      apiKey: "umami_key",
      username: undefined,
      password: undefined,
    });
  });

  it("tests a cloud key with a read of the account", async () => {
    const calls = mockFetch([{ body: { user: {} } }]);
    await credentialTypes[0]?.test?.(cloud as never);
    assert.equal(calls[0]?.url, "https://api.umami.is/v1/me");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0])["x-umami-api-key"], "cloud-key");
  });

  it("tests a self-hosted login", async () => {
    const calls = mockFetch([{ body: { token: "tok" } }, { body: { id: "u" } }]);
    await credentialTypes[0]?.test?.(selfLogin as never);
    assert.equal(calls[0]?.url, "https://umami.example.com/api/auth/login");
    assert.deepEqual(JSON.parse(String(calls[0]?.init.body)), {
      username: "admin",
      password: "pw",
    });
    assert.equal(calls[1]?.url, "https://umami.example.com/api/me");
    assert.equal(headersOf(calls[1]).authorization, "Bearer tok");
  });

  it("fails the test with a bad key", async () => {
    mockFetch([
      { status: 401, body: { error: { code: "unauthorized", message: "Unauthorized." } } },
    ]);
    await assert.rejects(
      async () => await credentialTypes[0]?.test?.(cloud as never),
      /failed \(401\).*Unauthorized.*did not accept.*unauthorized/s,
    );
  });
});

describe("umami requests", () => {
  for (const [resource, operation, config, request, body] of [...ROWS, ...SEND_ROWS]) {
    it(`${resource}.${operation}`, async () => {
      const calls = mockFetch([{ body: {} }]);
      await run({ resource, operation, ...IDS, ...config, userAgent: "UA/1" });
      const call = calls[0];
      const [method, target] = request.split(" ");
      const isSend = resource === "send";
      const base = isSend ? "https://gateway.umami.is/api" : "https://api.umami.is/v1";
      assert.equal(call?.init.method, method);
      assert.equal(call?.url, `${base}${target}`);
      const headers = headersOf(call);
      if (isSend) {
        assert.equal(headers["x-umami-api-key"], undefined);
        assert.equal(headers["user-agent"], "UA/1");
      } else {
        assert.equal(headers["x-umami-api-key"], "cloud-key");
      }
      if (body === undefined) assert.equal(call?.init.body, undefined);
      else {
        assert.deepEqual(JSON.parse(String(call?.init.body)), body);
        assert.equal(headers["content-type"], "application/json");
      }
    });
  }

  it("sends the date range and the filters of a stats call", () => {
    const { call } = buildRequest(
      umamiConfig.parse({
        resource: "stats",
        operation: "getStats",
        websiteId: "w1",
        dateRange: { startAt: 1, endAt: 2, unit: "day", compare: "prev", timezone: "UTC" },
        filters: { path: "/a", utmSource: "x", eventType: 2, match: "any" },
      }),
    );
    assert.deepEqual(call.query, {
      startAt: 1,
      endAt: 2,
      unit: "day",
      compare: "prev",
      timezone: "UTC",
      path: "/a",
      utmSource: "x",
      eventType: 2,
      match: "any",
    });
  });

  it("encodes IDs in the path", () => {
    const { call } = buildRequest(
      umamiConfig.parse({ resource: "website", operation: "get", websiteId: "a/b c" }),
    );
    assert.equal(call.path, "/websites/a%2Fb%20c");
  });

  it("uses a default user agent for send calls", () => {
    const { call } = buildRequest(
      umamiConfig.parse({ resource: "send", operation: "event", website: "w", name: "n" }),
    );
    assert.equal(call.send?.userAgent, DEFAULT_USER_AGENT);
  });

  it("fails without a required field and with bad JSON", () => {
    const build = (config: Record<string, unknown>) => buildRequest(umamiConfig.parse(config));
    assert.throws(() => build({ resource: "website", operation: "get" }), /needs "websiteId"/);
    assert.throws(
      () => build({ resource: "stats", operation: "getMetrics", websiteId: "w" }),
      /needs "type"/,
    );
    assert.throws(
      () =>
        build({
          resource: "segment",
          operation: "create",
          websiteId: "w",
          name: "n",
          type: "segment",
          parameters: "{",
        }),
      /must be JSON/,
    );
    assert.throws(() => build({ resource: "send", operation: "batch", body: "{}" }), /JSON array/);
    assert.throws(
      () =>
        build({
          resource: "funnel",
          operation: "create",
          websiteId: "w",
          name: "n",
          window: 1,
          steps: "{}",
        }),
      /JSON array/,
    );
  });
});

describe("umami call", () => {
  it("sends a self-hosted API key as a bearer token", async () => {
    const calls = mockFetch([{ body: { id: "w1" } }]);
    const result = await run({ resource: "website", operation: "get", websiteId: "w1" }, selfKey);
    assert.equal(calls[0]?.url, "https://umami.example.com/api/websites/w1");
    assert.equal(headersOf(calls[0]).authorization, "Bearer umami_key");
    assert.deepEqual(result, { port: "out", data: { id: "w1" } });
  });

  it("logs in one time and reuses the token", async () => {
    const calls = mockFetch([{ body: { token: "tok" } }, { body: {} }, { body: {} }]);
    await run({ resource: "website", operation: "get", websiteId: "w1" }, selfLogin);
    await run({ resource: "website", operation: "get", websiteId: "w2" }, selfLogin);
    assert.equal(calls.length, 3);
    assert.equal(headersOf(calls[2]).authorization, "Bearer tok");
  });

  it("logs in again when the token is old", async () => {
    const calls = mockFetch([
      { body: { token: "old" } },
      { status: 401, body: { error: "Unauthorized" } },
      { body: { token: "new" } },
      { body: { ok: true } },
    ]);
    const answer = await callUmami(umamiAccess(selfLogin), { method: "GET", path: "/me" }, options);
    assert.deepEqual(answer, { ok: true });
    assert.equal(headersOf(calls[3]).authorization, "Bearer new");
  });

  it("does not use a login with two-factor sign-in", async () => {
    mockFetch([{ body: { requiresTwoFactor: true, partialToken: "p" } }]);
    await assert.rejects(
      async () => await callUmami(umamiAccess(selfLogin), { method: "GET", path: "/me" }, options),
      /two-factor/,
    );
  });

  it("gives the rate limit with the time to wait", async () => {
    mockFetch([{ status: 429, headers: { "retry-after": "7" } }]);
    await assert.rejects(
      async () =>
        await callUmami(umamiAccess(cloud), { method: "GET", path: "/websites" }, options),
      (error: unknown) =>
        error instanceof UmamiError &&
        error.status === 429 &&
        error.retryAfter === 7 &&
        /Try again in 7 seconds/.test(error.message),
    );
  });

  it("makes errors from both answer shapes, without the key", () => {
    const one = umamiErrorOf("GET /websites", 404, {
      error: { code: "not-found", message: "No site." },
    });
    assert.match(one.message, /No site\..*Check the ID.*not-found/);
    const two = umamiErrorOf("GET /websites", 403, { error: "Forbidden" });
    assert.match(two.message, /Forbidden.*cannot do this/);
    assert.doesNotMatch(one.message + two.message, /cloud-key/);
  });

  it("gives success for an empty answer and text for a text answer", async () => {
    mockFetch([{ status: 204 }]);
    assert.deepEqual(await run({ resource: "website", operation: "delete", websiteId: "w1" }), {
      port: "out",
      data: { success: true },
    });
    mockFetch([{ text: '"UEsDBA=="' }]);
    assert.deepEqual(await run({ resource: "website", operation: "export", websiteId: "w1" }), {
      port: "out",
      data: { data: "UEsDBA==" },
    });
  });

  it("gives an array answer as items", async () => {
    mockFetch([{ body: [{ x: "/a", y: 3 }] }]);
    assert.deepEqual(
      await run({ resource: "stats", operation: "getMetrics", websiteId: "w1", type: "path" }),
      { port: "out", data: [{ x: "/a", y: 3 }] },
    );
  });
});

describe("umami lists", () => {
  const page = (from: number, size: number, count: number) => ({
    body: { data: Array.from({ length: size }, (_, i) => ({ id: from + i })), count },
  });

  it("collects pages until the count", async () => {
    const calls = mockFetch([page(0, 100, 130), page(100, 30, 130)]);
    const items = await callUmamiList(
      umamiAccess(cloud),
      { method: "GET", path: "/websites" },
      null,
      options,
    );
    assert.equal(items.length, 130);
    assert.equal(calls.length, 2);
    assert.match(calls[1]?.url ?? "", /page=2&pageSize=100/);
  });

  it("stops at the limit", async () => {
    const calls = mockFetch([page(0, 3, 50)]);
    const result = await run({ resource: "website", operation: "getAll", limit: 3 });
    assert.equal(calls.length, 1);
    assert.match(calls[0]?.url ?? "", /page=1&pageSize=3/);
    assert.deepEqual(result, { port: "out", data: [{ id: 0 }, { id: 1 }, { id: 2 }] });
  });

  it("returns all items with returnAll", async () => {
    mockFetch([page(0, 100, 101), page(100, 1, 101)]);
    const result = (await run({ resource: "website", operation: "getAll", returnAll: true })) as {
      data: unknown[];
    };
    assert.equal(result.data.length, 101);
  });
});
