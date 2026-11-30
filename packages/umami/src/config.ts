// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the Umami REST API.
// Each operation is one entry of ENDPOINTS. The fields of the form come from the same table.

export const RESOURCES = [
  "website",
  "stats",
  "event",
  "eventData",
  "session",
  "sessionData",
  "report",
  "funnel",
  "goal",
  "segment",
  "annotation",
  "error",
  "replay",
  "link",
  "pixel",
  "realtime",
  "user",
  "team",
  "me",
  "send",
] as const;
export type Resource = (typeof RESOURCES)[number];

/**
 * One API call.
 * - `query` and `body` have entries: `key`, or `target=key`. `target` can have dots for a nested
 *   body. A `!` at the end means the field is required.
 * - `raw` is the field that has the whole JSON body.
 * - `range` adds the date range. `filters` adds the date range and the filters.
 * - `list` is a list with pages. `send` goes to the send address.
 * - `uses` are more fields that the call needs.
 */
export type Endpoint = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  query?: string[];
  body?: string[];
  raw?: string;
  extra?: Record<string, unknown>;
  range?: boolean;
  filters?: boolean;
  list?: boolean;
  send?: boolean;
  uses?: string[];
};

const get = (path: string, more: Partial<Endpoint> = {}): Endpoint => ({
  method: "GET",
  path,
  ...more,
});
const post = (path: string, more: Partial<Endpoint> = {}): Endpoint => ({
  method: "POST",
  path,
  ...more,
});
const del = (path: string): Endpoint => ({ method: "DELETE", path });

const W = "/websites/{websiteId}";
const PAGED_SORT = ["orderBy", "sortDescending"];
const SEARCH = ["search"];
const stat = (rest: string, more: Partial<Endpoint> = {}) =>
  get(`${W}${rest}`, { filters: true, ...more });

const SEND_FIELDS = [
  "payload.website=website!",
  "payload.hostname=hostname",
  "payload.language=language",
  "payload.screen=screen",
  "payload.url=url",
  "payload.referrer=referrer",
  "payload.title=title",
  "payload.tag=tag",
  "payload.id=id",
  "payload.name=name",
  "payload.data=data",
];

export const ENDPOINTS: Record<Resource, Record<string, Endpoint>> = {
  website: {
    getAll: get("/websites", {
      list: true,
      query: [...SEARCH, ...PAGED_SORT, "includeTeams"],
    }),
    get: get(W),
    create: post("/websites", { body: ["name!", "domain!", "shareId", "teamId"] }),
    update: post(W, { body: ["name", "domain", "shareId", "replayConfig"] }),
    delete: del(W),
    reset: post(`${W}/reset`),
    transfer: post(`${W}/transfer`, { body: ["userId", "teamId"] }),
    getCharts: get("/websites/charts", { query: ["ids!"], range: true }),
    getDateRange: get(`${W}/daterange`),
    getValues: stat("/values", { query: ["type!", "search"] }),
    export: stat("/export"),
  },
  stats: {
    getStats: stat("/stats"),
    getPageviews: stat("/pageviews"),
    getMetrics: stat("/metrics", { query: ["type!", "limit", "offset", "search"] }),
    getExpandedMetrics: stat("/metrics/expanded", {
      query: ["type!", "limit", "offset", "search"],
    }),
    getBreakdown: stat("/breakdown", { query: ["fields!"] }),
    getUtmMetrics: stat("/utm/metrics", { query: ["type!"] }),
    getActive: get(`${W}/active`),
  },
  event: {
    getAll: stat("/events", { list: true, query: SEARCH }),
    getSeries: stat("/events/series", { query: ["limit"] }),
    getStats: stat("/events/stats"),
  },
  eventData: {
    getAll: stat("/event-data", { list: true }),
    get: get(`${W}/event-data/{eventId}`),
    getEvents: stat("/event-data/events"),
    getFields: stat("/event-data/fields", { query: ["eventName"] }),
    getProperties: stat("/event-data/properties"),
    getStats: stat("/event-data/stats"),
    getValues: stat("/event-data/values", {
      query: ["eventName", "propertyName!", "dataType"],
    }),
    getPivot: stat("/event-data-pivot", { list: true, query: ["eventName!"] }),
    getArraySeries: stat("/event-data-pivot/array-series", {
      query: ["eventName!", "propertyName!"],
    }),
    getDateSeries: stat("/event-data-pivot/date-series", {
      query: ["eventName!", "propertyName!"],
    }),
    getNumericSeries: stat("/event-data-pivot/numeric-series", {
      query: ["eventName!", "propertyName!", "metric"],
    }),
    getNumericStats: stat("/event-data-pivot/numeric-stats", {
      query: ["eventName!", "propertyName!"],
    }),
    getPropertySeries: stat("/event-data-pivot/property-series", {
      query: ["eventName!", "propertyName!"],
    }),
  },
  session: {
    getAll: stat("/sessions", { list: true, query: SEARCH }),
    get: get(`${W}/sessions/{sessionId}`),
    delete: del(`${W}/sessions/{sessionId}`),
    getStats: stat("/sessions/stats"),
    getWeekly: stat("/sessions/weekly"),
    getActivity: stat("/sessions/{sessionId}/activity"),
    getProperties: get(`${W}/sessions/{sessionId}/properties`),
    getReplays: stat("/sessions/{sessionId}/replays", { list: true, query: SEARCH }),
  },
  sessionData: {
    getPivot: stat("/session-data-pivot", { list: true, query: ["propertyName!"] }),
    getArraySeries: stat("/session-data/array-series", { query: ["propertyName!"] }),
    getDateSeries: stat("/session-data/date-series", { query: ["propertyName!"] }),
    getNumericSeries: stat("/session-data/numeric-series", {
      query: ["propertyName!", "metric"],
    }),
    getNumericStats: stat("/session-data/numeric-stats", { query: ["propertyName!"] }),
    getProperties: stat("/session-data/properties", { query: ["propertyName"] }),
    getPropertySeries: stat("/session-data/property-series", { query: ["propertyName!"] }),
    getStats: stat("/session-data/stats", { query: ["propertyName!"] }),
    getValues: stat("/session-data/values", { query: ["propertyName", "dataType"] }),
  },
  report: {
    getFunnel: stat("/funnels/stats", { query: ["window!", "steps!"] }),
    getGoal: stat("/goals/stats", { query: ["type!", "value!"] }),
    getJourney: stat("/journeys", { query: ["steps=journeySteps!", "startStep", "endStep"] }),
    getRetention: stat("/retention"),
    getAttribution: stat("/attribution", { query: ["model!", "type!", "step!", "currency"] }),
    getRevenueChart: stat("/revenue/chart", { query: ["currency!"] }),
    getRevenueMetrics: stat("/revenue/metrics", { query: ["type!", "currency!"] }),
    getRevenueSessions: stat("/revenue/sessions", {
      list: true,
      query: ["currency!", "search"],
    }),
    getRevenueStats: stat("/revenue/stats", { query: ["currency!"] }),
    getPerformanceChart: stat("/performance/chart", { query: ["metric"] }),
    getPerformanceMetrics: stat("/performance/metrics", { query: ["metric", "type!", "limit"] }),
    getPerformanceStats: stat("/performance/stats"),
    getHeatmap: stat("/heatmaps", { query: ["urlPath", "mode"] }),
  },
  funnel: {
    getAll: get(`${W}/funnels`, { list: true, query: SEARCH }),
    get: get(`${W}/funnels/{funnelId}`),
    create: post(`${W}/funnels`, {
      body: ["name!", "description", "parameters.steps=steps!", "parameters.window=window!"],
    }),
    update: post(`${W}/funnels/{funnelId}`, {
      body: ["name!", "description", "parameters.steps=steps!", "parameters.window=window!"],
    }),
    delete: del(`${W}/funnels/{funnelId}`),
    getStats: stat("/funnels/{funnelId}/stats"),
    getBreakdown: stat("/funnels/{funnelId}/breakdown", { query: ["field!"] }),
    getChart: stat("/funnels/{funnelId}/chart"),
    getTimes: stat("/funnels/{funnelId}/times"),
  },
  goal: {
    getAll: get(`${W}/goals`, { list: true, query: SEARCH }),
    get: get(`${W}/goals/{goalId}`),
    create: post(`${W}/goals`, {
      body: ["name!", "description", "parameters.type=type!", "parameters.value=value!"],
    }),
    update: post(`${W}/goals/{goalId}`, {
      body: ["name!", "description", "parameters.type=type!", "parameters.value=value!"],
    }),
    delete: del(`${W}/goals/{goalId}`),
    getStats: stat("/goals/{goalId}/stats"),
    getBreakdown: stat("/goals/{goalId}/breakdown", { query: ["field!"] }),
    getChart: stat("/goals/{goalId}/chart"),
    getSummary: stat("/goals/{goalId}/summary"),
  },
  segment: {
    getAll: get(`${W}/segments`, { query: ["type!", "search"] }),
    get: get(`${W}/segments/{segmentId}`),
    create: post(`${W}/segments`, { body: ["name!", "type!", "parameters!"] }),
    update: post(`${W}/segments/{segmentId}`, { body: ["name!", "type!", "parameters!"] }),
    delete: del(`${W}/segments/{segmentId}`),
  },
  annotation: {
    getAll: get(`${W}/annotations`, { list: true, range: true, query: SEARCH }),
    get: get(`${W}/annotations/{annotationId}`),
    create: post(`${W}/annotations`, { body: ["date!", "note!", "allDay"] }),
    update: post(`${W}/annotations/{annotationId}`, { body: ["date!", "note!", "allDay"] }),
    delete: del(`${W}/annotations/{annotationId}`),
  },
  error: {
    getAll: stat("/errors", {
      list: true,
      query: ["status", "search", "release", "environment", "urlPath"],
    }),
    get: stat("/errors/{issueId}", {
      query: ["status", "search", "release", "environment", "urlPath"],
    }),
    update: {
      method: "PATCH",
      path: `${W}/errors/{issueId}`,
      body: ["status!"],
    },
    getStats: stat("/errors/stats", {
      query: ["status", "search", "release", "environment", "urlPath"],
    }),
    getValues: stat("/errors/values", {
      query: ["type!", "status", "search", "release", "environment", "urlPath", "value"],
    }),
    getEvents: stat("/errors/{issueId}/events", {
      list: true,
      query: ["status", "search", "release", "environment", "urlPath"],
    }),
    getEvent: get(`${W}/errors/{issueId}/events/{eventId}`),
    getIssueValues: stat("/errors/{issueId}/values", {
      query: ["type!", "status", "search", "release", "environment", "urlPath", "value"],
    }),
  },
  replay: {
    getAll: stat("/replays", { list: true, query: ["minDuration", "search"] }),
    get: get(`${W}/replays/{replayId}`),
    getSaved: get(`${W}/replays/saved`, { list: true, query: SEARCH }),
    isSaved: get(`${W}/replays/saved/{replayId}`),
    save: post(`${W}/replays/saved/{replayId}`, { body: ["isSaved!", "name"] }),
    getRecorder: get(`${W}/recorder`),
  },
  link: {
    getAll: get("/links", { list: true, query: [...SEARCH, ...PAGED_SORT] }),
    get: get("/links/{linkId}"),
    create: post("/links", { body: ["name!", "slug!", "url!", "teamId"] }),
    update: post("/links/{linkId}", { body: ["name", "slug", "url"] }),
    delete: del("/links/{linkId}"),
    getCharts: get("/links/charts", { query: ["ids!"], range: true }),
  },
  pixel: {
    getAll: get("/pixels", { list: true, query: [...SEARCH, ...PAGED_SORT] }),
    get: get("/pixels/{pixelId}"),
    create: post("/pixels", { body: ["name!", "slug!", "teamId"] }),
    update: post("/pixels/{pixelId}", { body: ["name", "slug"] }),
    delete: del("/pixels/{pixelId}"),
    getCharts: get("/pixels/charts", { query: ["ids!"], range: true }),
  },
  realtime: {
    get: get("/realtime/{websiteId}", { filters: true }),
  },
  user: {
    get: get("/users/{userId}"),
    create: post("/users", { body: ["username!", "password!", "role!", "id"] }),
    update: post("/users/{userId}", { body: ["username", "password", "role"] }),
    delete: del("/users/{userId}"),
    getTeams: get("/users/{userId}/teams", { list: true, query: PAGED_SORT }),
    getWebsites: get("/users/{userId}/websites", {
      list: true,
      query: [...SEARCH, ...PAGED_SORT, "includeTeams"],
    }),
  },
  team: {
    getAll: get("/teams", { list: true, query: PAGED_SORT }),
    get: get("/teams/{teamId}"),
    create: post("/teams", { body: ["name!", "ownerId"] }),
    update: post("/teams/{teamId}", { body: ["name", "accessCode"] }),
    delete: del("/teams/{teamId}"),
    join: post("/teams/join", { body: ["accessCode!"] }),
    getUsers: get("/teams/{teamId}/users", { list: true, query: SEARCH }),
    getUser: get("/teams/{teamId}/users/{userId}"),
    addUser: post("/teams/{teamId}/users", { body: ["userId!", "role!"] }),
    updateUser: post("/teams/{teamId}/users/{userId}", { body: ["role!"] }),
    removeUser: del("/teams/{teamId}/users/{userId}"),
    getWebsites: get("/teams/{teamId}/websites", {
      list: true,
      query: [...SEARCH, ...PAGED_SORT],
    }),
    getLinks: get("/teams/{teamId}/links", { list: true, query: [...SEARCH, ...PAGED_SORT] }),
    getPixels: get("/teams/{teamId}/pixels", { list: true, query: [...SEARCH, ...PAGED_SORT] }),
  },
  me: {
    get: get("/me"),
    getTeams: get("/me/teams", { list: true, query: PAGED_SORT }),
    getWebsites: get("/me/websites", {
      list: true,
      query: [...PAGED_SORT, "includeTeams"],
    }),
    getApiKeys: get("/me/api-keys"),
    createApiKey: post("/me/api-keys", { body: ["name!"] }),
    deleteApiKey: del("/me/api-keys/{keyId}"),
    updatePassword: post("/me/password", { body: ["currentPassword!", "newPassword!"] }),
  },
  send: {
    pageview: post("/send", {
      send: true,
      extra: { type: "event" },
      body: SEND_FIELDS.map((entry) => (entry === "payload.url=url" ? "payload.url=url!" : entry)),
      uses: ["userAgent"],
    }),
    event: post("/send", {
      send: true,
      extra: { type: "event" },
      body: SEND_FIELDS.map((entry) =>
        entry === "payload.name=name" ? "payload.name=name!" : entry,
      ),
      uses: ["userAgent"],
    }),
    identify: post("/send", {
      send: true,
      extra: { type: "identify" },
      body: ["payload.website=website!", "payload.id=id!", "payload.data=data"],
      uses: ["userAgent"],
    }),
    batch: post("/batch", { send: true, raw: "body", uses: ["userAgent"] }),
    record: post("/record", { send: true, raw: "body", uses: ["userAgent"] }),
  },
};

/** The key of a query or body entry, and its target and required flag. */
export function entryOf(raw: string): { target: string; key: string; required: boolean } {
  const required = raw.endsWith("!");
  const entry = required ? raw.slice(0, -1) : raw;
  const [target = entry, key = target] = entry.split("=");
  return { target, key, required };
}

/** The keys of the path, such as `websiteId`, in a path. */
export const pathKeysOf = (path: string): string[] =>
  [...path.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? "");

const operationsOf = (resource: Resource): string[] => Object.keys(ENDPOINTS[resource]);

export const OPERATIONS_OF: Record<Resource, string[]> = Object.fromEntries(
  RESOURCES.map((resource) => [resource, operationsOf(resource)]),
) as Record<Resource, string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** The fields that an endpoint needs. */
export function fieldsOf(endpoint: Endpoint): string[] {
  const keys = [
    ...pathKeysOf(endpoint.path),
    ...(endpoint.query ?? []).map((raw) => entryOf(raw).key),
    ...(endpoint.body ?? []).map((raw) => entryOf(raw).key),
    ...(endpoint.raw ? [endpoint.raw] : []),
    ...(endpoint.uses ?? []),
  ];
  return [...new Set(keys)];
}

type Group = { resource: string[]; operation: string[] };

/** The fields that must have a value: the path, the raw body, and each entry with `!`. */
function requiredFieldsOf(endpoint: Endpoint): string[] {
  return [
    ...pathKeysOf(endpoint.path),
    ...[...(endpoint.query ?? []), ...(endpoint.body ?? [])]
      .map(entryOf)
      .filter((entry) => entry.required)
      .map((entry) => entry.key),
    ...(endpoint.raw ? [endpoint.raw] : []),
  ];
}

/** The operations of each resource whose endpoint passes a test. */
const groupsOf = (test: (endpoint: Endpoint) => boolean): Group[] =>
  RESOURCES.flatMap((resource) => {
    const operation = Object.entries(ENDPOINTS[resource])
      .filter(([, endpoint]) => test(endpoint))
      .map(([name]) => name);
    return operation.length > 0 ? [{ resource: [resource], operation }] : [];
  });

/** Show a field for the operations that use it, and mark the operations that need it. */
const showFor = (key: string): { showWhen: Group[]; requiredWhen?: Group[] } => {
  const showWhen = groupsOf((endpoint) => fieldsOf(endpoint).includes(key));
  const requiredWhen = groupsOf((endpoint) => requiredFieldsOf(endpoint).includes(key));
  return { showWhen, ...(requiredWhen.length > 0 ? { requiredWhen } : {}) };
};

/** Show a field for the operations that match a test. */
const showIf = (test: (endpoint: Endpoint) => boolean, extra: Record<string, unknown[]> = {}) => ({
  showWhen: RESOURCES.flatMap((resource) => {
    const operation = Object.entries(ENDPOINTS[resource])
      .filter(([, endpoint]) => test(endpoint))
      .map(([name]) => name);
    return operation.length > 0 ? [{ resource: [resource], operation, ...extra }] : [];
  }),
});

const str = (key: string, title: string, description?: string) =>
  z
    .string()
    .optional()
    .meta({ ...showFor(key), title, ...(description ? { description } : {}) });
const num = (key: string, title: string, description?: string) =>
  z
    .number()
    .optional()
    .meta({ ...showFor(key), title, ...(description ? { description } : {}) });
const flag = (key: string, title: string, description?: string) =>
  z
    .boolean()
    .optional()
    .meta({ ...showFor(key), title, ...(description ? { description } : {}) });

const UNITS = ["minute", "hour", "day", "month", "year"] as const;
const OPERATION_NAMES: Record<string, string> = {
  getAll: "Get Many",
  getApiKeys: "Get API Keys",
  createApiKey: "Create API Key",
  deleteApiKey: "Delete API Key",
  getRecorder: "Get Recorder Settings",
  isSaved: "Is Saved",
};
const labelOf = (operation: string): string =>
  OPERATION_NAMES[operation] ??
  operation
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (first) => first.toUpperCase())
    .replace("Utm", "UTM");

const FILTER_TEXT = {
  path: "Page path",
  referrer: "Referrer",
  title: "Page title",
  query: "Query string of the page",
  os: "Operating system",
  browser: "Browser",
  device: "Device",
  country: "Country code",
  region: "Region",
  city: "City",
  tag: "Tag",
  hostname: "Hostname",
  distinctId: "Distinct ID",
  language: "Language",
  event: "Event name",
  utmSource: "UTM source",
  utmMedium: "UTM medium",
  utmCampaign: "UTM campaign",
  utmContent: "UTM content",
  utmTerm: "UTM term",
  segment: "ID of a saved segment",
  cohort: "ID of a saved cohort",
  excludeBounce: "Set any text to leave out visits with one pageview",
} as const;

const filterShape = Object.fromEntries(
  Object.entries(FILTER_TEXT).map(([key, description]) => [
    key,
    z.string().meta({ description: `Only data with this value. ${description}` }),
  ]),
) as Record<keyof typeof FILTER_TEXT, z.ZodString>;

export const umamiConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("website")
      .meta({
        labels: {
          website: "Website",
          stats: "Website Stats",
          event: "Event",
          eventData: "Event Data",
          session: "Session",
          sessionData: "Session Data",
          report: "Report",
          funnel: "Funnel",
          goal: "Goal",
          segment: "Segment or Cohort",
          annotation: "Annotation",
          error: "Error",
          replay: "Session Replay",
          link: "Link",
          pixel: "Pixel",
          realtime: "Realtime",
          user: "User",
          team: "Team",
          me: "Me",
          send: "Send Data",
        },
        hints: {
          website: "Create, change, and delete websites",
          stats: "Totals, pageviews over time, and ranked metrics",
          event: "Tracked events, counts over time, and totals",
          eventData: "Custom properties of events",
          session: "Visitor sessions and their activity",
          sessionData: "Custom properties of sessions",
          report: "Funnel, goal, journey, retention, attribution, revenue, and performance reports",
          funnel: "Saved funnels and their results",
          goal: "Saved goals and their results",
          segment: "Saved segments and cohorts",
          annotation: "Dated notes on a website",
          error: "Error issues that the tracker found",
          replay: "Session replays",
          link: "Tracked links",
          pixel: "Tracking pixels",
          realtime: "Activity on a website now",
          user: "Users of a server (self-hosted)",
          team: "Teams, members, and their items",
          me: "Your account, teams, websites, and API keys",
          send: "Send a pageview, an event, or a visitor to Umami",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getAll")
      .meta({
        labels: Object.fromEntries(ALL_OPERATIONS.map((name) => [name, labelOf(name)])),
      }),

    // IDs
    websiteId: str("websiteId", "Website ID"),
    userId: str("userId", "User ID"),
    teamId: str("teamId", "Team ID"),
    sessionId: str("sessionId", "Session ID"),
    eventId: str("eventId", "Event ID"),
    funnelId: str("funnelId", "Funnel ID"),
    goalId: str("goalId", "Goal ID"),
    segmentId: str("segmentId", "Segment ID"),
    annotationId: str("annotationId", "Annotation ID"),
    issueId: str("issueId", "Error Issue ID"),
    replayId: str("replayId", "Replay ID"),
    linkId: str("linkId", "Link ID"),
    pixelId: str("pixelId", "Pixel ID"),
    keyId: str("keyId", "API Key ID"),

    // Query fields
    ids: str("ids", "IDs", "IDs separated by commas"),
    search: str("search", "Search", "Text to search for"),
    orderBy: str("orderBy", "Order By", "The field to sort by, such as name or createdAt"),
    sortDescending: flag("sortDescending", "Sort Descending"),
    includeTeams: flag("includeTeams", "Include Teams", "Also give the items of your teams"),
    type: str(
      "type",
      "Type",
      "Stats and metrics: the dimension, such as path, entry, exit, title, referrer, channel, country, browser, os, device, event. Segment: segment or cohort. Goal and attribution: path or event. Errors: release, environment, browser, or urlPath",
    ),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(50)
      .meta({
        showWhen: [
          ...showIf((endpoint) => endpoint.list === true, { returnAll: [false] }).showWhen,
          ...showFor("limit").showWhen,
        ],
      }),
    offset: num("offset", "Offset", "How many results to skip"),
    fields: str(
      "fields",
      "Fields",
      "Fields to group by, separated by commas, such as path,browser",
    ),
    urlPath: str("urlPath", "URL Path"),
    mode: str("mode", "Mode", "Heatmap mode: click or scroll"),
    minDuration: num("minDuration", "Minimum Duration", "In seconds"),
    eventName: str("eventName", "Event Name"),
    propertyName: str("propertyName", "Property Name"),
    dataType: str("dataType", "Data Type", "The data type of the property"),
    metric: str(
      "metric",
      "Metric",
      "Event data and session data: sum, avg, or count. Performance: lcp, inp, cls, fcp, or ttfb",
    ),
    field: str("field", "Field", "Split by browser, os, device, or country"),
    model: str("model", "Model", "firstClick or lastClick"),
    step: str("step", "Step", "The page path or the event name"),
    currency: str("currency", "Currency", "A currency code, such as USD"),
    window: num("window", "Window", "Minutes that a visitor has to finish the funnel"),
    steps: str(
      "steps",
      "Steps",
      'JSON array of steps, such as [{"type":"path","value":"/pricing"}]. The type is path or event',
    ),
    journeySteps: num("journeySteps", "Steps", "The number of steps. From 2 to 7"),
    startStep: str("startStep", "Start Step"),
    endStep: str("endStep", "End Step"),
    status: str("status", "Status", "unresolved, resolved, or ignored"),
    release: str("release", "Release"),
    environment: str("environment", "Environment"),
    value: str("value", "Value"),

    // Body fields
    name: str("name", "Name"),
    description: str("description", "Description"),
    domain: str("domain", "Domain"),
    shareId: str("shareId", "Share ID"),
    replayConfig: str(
      "replayConfig",
      "Replay Config",
      "JSON object, such as replayEnabled, heatmapEnabled, sampleRate, maskLevel, maxDuration",
    ),
    ownerId: str("ownerId", "Owner ID"),
    accessCode: str("accessCode", "Access Code"),
    role: str(
      "role",
      "Role",
      "User: admin, user, or view-only. Team member: team-manager, team-member, or team-view-only",
    ),
    username: str("username", "User Name"),
    password: str("password", "Password"),
    currentPassword: str("currentPassword", "Current Password"),
    newPassword: str("newPassword", "New Password"),
    date: str("date", "Date", "An ISO 8601 date or date and time"),
    note: str("note", "Note"),
    allDay: flag("allDay", "All Day"),
    parameters: str(
      "parameters",
      "Parameters",
      "JSON object with the filters of the segment or cohort",
    ),
    slug: str("slug", "Slug"),
    url: str("url", "URL"),
    isSaved: flag("isSaved", "Is Saved", "Set to false to remove the replay from the saved list"),

    // Send fields
    website: str("website", "Website ID"),
    hostname: str("hostname", "Hostname"),
    language: str("language", "Language", "For example en-US"),
    screen: str("screen", "Screen", "For example 1920x1080"),
    title: str("title", "Page Title"),
    referrer: str("referrer", "Referrer"),
    tag: str("tag", "Tag"),
    id: str("id", "Distinct ID", "Identifies the visitor"),
    data: str("data", "Data", "JSON object with more data"),
    body: str(
      "body",
      "Body",
      "JSON. For Batch: an array of send bodies. For Record: the replay or heatmap body",
    ),
    userAgent: z
      .string()
      .optional()
      .meta({
        ...showFor("userAgent"),
        title: "User Agent",
        description: "Umami drops requests without a browser user agent. Empty: a default value",
      }),

    dateRange: z
      .object({
        startAt: z.number().int().meta({
          title: "Start At",
          description: "A Unix time in milliseconds",
        }),
        endAt: z
          .number()
          .int()
          .meta({ title: "End At", description: "A Unix time in milliseconds" }),
        startDate: z.string().meta({ title: "Start Date", description: "An ISO 8601 date" }),
        endDate: z.string().meta({ title: "End Date", description: "An ISO 8601 date" }),
        period: z.string().meta({
          description:
            "A relative range, such as 7d or 30day. Used in place of the start and the end",
        }),
        timezone: z.string().meta({ description: "An IANA zone, such as America/New_York" }),
        unit: z.enum(UNITS).meta({ description: "The time interval of the results" }),
        compare: z.enum(["prev", "yoy"]).meta({
          labels: { prev: "Previous period", yoy: "Same period last year" },
          description: "Add a comparison period",
        }),
      })
      .partial()
      .default({})
      .meta({
        ...showIf((endpoint) => endpoint.range === true || endpoint.filters === true),
        title: "Date Range",
      }),
    filters: z
      .object({
        ...filterShape,
        eventType: z.number().int().meta({ description: "1 for a pageview, 2 for an event" }),
        match: z.enum(["all", "any"]).meta({
          description: "Data must match all of the filters, or any of them",
        }),
      })
      .partial()
      .default({})
      .meta({ ...showIf((endpoint) => endpoint.filters === true), title: "Filters" }),

    returnAll: z
      .boolean()
      .default(false)
      .meta(showIf((endpoint) => endpoint.list === true)),
    timeoutMs: z.number().int().min(1).max(300_000).default(30_000),
  })
  .superRefine((config, context) => {
    if (!OPERATIONS_OF[config.resource].includes(config.operation)) {
      context.addIssue({
        code: "custom",
        path: ["operation"],
        message: `"${config.operation}" is not an operation of "${config.resource}"`,
      });
    }
  });

export type UmamiConfig = z.output<typeof umamiConfig>;
