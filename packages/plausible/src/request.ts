// SPDX-License-Identifier: AGPL-3.0-only
import type { Call, ListSpec } from "./api";
import type { PlausibleConfig } from "./config";

export type PlausibleRequest = {
  call: Call;
  /** A list: where the items are, and how the pages work. */
  list?: ListSpec;
};

/** Comma separated text as a list. Empty items go away. */
export const listOf = (text: string | undefined): string[] =>
  (text ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`Plausible ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation).trim());

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** A body without the fields that are undefined. */
const compact = (body: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined));

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A JSON value from text, for a field with a JSON type. */
function json(value: string | undefined, name: string, kind: "object" | "array") {
  if (!value?.trim()) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`"${name}" must be JSON`);
  }
  const ok = kind === "array" ? Array.isArray(parsed) : isObject(parsed);
  if (!ok) throw new Error(`"${name}" must be a JSON ${kind}`);
  return parsed;
}

/** An object that is not empty, or undefined. */
const nonEmpty = (value: Record<string, unknown>): Record<string, unknown> | undefined =>
  Object.keys(value).length > 0 ? value : undefined;

const BREAKDOWN_MAX = 1000;

/** The Plausible call for one operation, without the network. */
export function buildRequest(c: PlausibleConfig): PlausibleRequest {
  const op = `${c.resource}.${c.operation}`;
  const site = () => need(text(c.siteId), "siteId", op);
  const sitePath = () => id(c.siteId, "siteId", op);

  switch (op) {
    // stats, API v2
    case "stats.query": {
      const range =
        c.dateRange === "custom"
          ? [
              need(text(c.dateRangeFrom), "dateRangeFrom", op),
              need(text(c.dateRangeTo), "dateRangeTo", op),
            ]
          : c.dateRange;
      const include = nonEmpty(
        compact({
          imports: c.includeImports ? true : undefined,
          time_labels: c.includeTimeLabels ? true : undefined,
          total_rows: c.includeTotalRows ? true : undefined,
        }),
      );
      const pagination = nonEmpty(
        compact({ limit: c.paginationLimit, offset: c.paginationOffset }),
      );
      return {
        call: {
          method: "POST",
          path: "/api/v2/query",
          body: compact({
            site_id: site(),
            date_range: range,
            metrics: need(c.metrics.length > 0 ? c.metrics : undefined, "metrics", op),
            dimensions: listOf(c.dimensions).length > 0 ? listOf(c.dimensions) : undefined,
            filters: json(c.filters, "filters", "array"),
            order_by: json(c.orderBy, "orderBy", "array"),
            include,
            pagination,
          }),
        },
      };
    }

    // stats, API v1
    case "stats.realtime":
      return {
        call: {
          method: "GET",
          path: "/api/v1/stats/realtime/visitors",
          query: { site_id: site() },
        },
      };
    case "stats.aggregate":
    case "stats.timeseries":
    case "stats.breakdown": {
      const kind = c.operation;
      if (kind === "breakdown" && c.limit > BREAKDOWN_MAX) {
        throw new Error(`Plausible ${op}: "limit" must be at most ${BREAKDOWN_MAX}`);
      }
      return {
        call: {
          method: "GET",
          path: `/api/v1/stats/${kind}`,
          query: {
            site_id: site(),
            period: c.period,
            date: text(c.date),
            property: kind === "breakdown" ? need(text(c.property), "property", op) : undefined,
            metrics: c.metrics.length > 0 ? c.metrics.join(",") : undefined,
            filters: text(c.filters),
            with_imported: c.withImported ? "true" : undefined,
            compare: kind === "aggregate" && c.compare !== "none" ? c.compare : undefined,
            interval: kind === "timeseries" && c.interval !== "default" ? c.interval : undefined,
            limit: kind === "breakdown" ? c.limit : undefined,
            page: kind === "breakdown" ? c.page : undefined,
          },
        },
      };
    }

    // event
    case "event.send": {
      const amount = text(c.revenueAmount);
      const currency = text(c.revenueCurrency);
      if ((amount === undefined) !== (currency === undefined)) {
        throw new Error(`Plausible ${op} needs both "revenueCurrency" and "revenueAmount"`);
      }
      const ip = text(c.forwardedFor);
      return {
        call: {
          method: "POST",
          path: "/api/event",
          auth: false,
          headers: {
            "user-agent": need(text(c.userAgent), "userAgent", op),
            ...(ip ? { "x-forwarded-for": ip } : {}),
            ...(c.debugRequest ? { "x-debug-request": "true" } : {}),
          },
          body: compact({
            name: need(text(c.eventName), "eventName", op),
            url: need(text(c.url), "url", op),
            domain: need(text(c.domain), "domain", op),
            referrer: text(c.referrer),
            props: json(c.props, "props", "object"),
            revenue: amount && currency ? { currency, amount } : undefined,
            interactive: c.interactive ? undefined : false,
          }),
        },
      };
    }
    case "event.health":
      return { call: { method: "GET", path: "/api/health", auth: false } };

    // site
    case "site.getAll":
      return {
        call: { method: "GET", path: "/api/v1/sites", query: { team_id: text(c.teamId) } },
        list: { itemsKey: "sites", mode: "cursor" },
      };
    case "site.get":
      return { call: { method: "GET", path: `/api/v1/sites/${sitePath()}` } };
    case "site.create":
      return {
        call: {
          method: "POST",
          path: "/api/v1/sites",
          body: compact({
            domain: need(text(c.domain), "domain", op),
            timezone: text(c.timezone),
            team_id: text(c.teamId),
            tracker_script_configuration: nonEmpty(c.trackerScriptConfiguration),
          }),
        },
      };
    case "site.update":
      return {
        call: {
          method: "PUT",
          path: `/api/v1/sites/${sitePath()}`,
          body: compact({
            domain: text(c.domain),
            tracker_script_configuration: nonEmpty(c.trackerScriptConfiguration),
          }),
        },
      };
    case "site.delete":
      return { call: { method: "DELETE", path: `/api/v1/sites/${sitePath()}` } };

    // team
    case "team.getAll":
      return {
        call: { method: "GET", path: "/api/v1/sites/teams" },
        list: { itemsKey: "teams", mode: "cursor" },
      };

    // sharedLink
    case "sharedLink.findOrCreate":
      return {
        call: {
          method: "PUT",
          path: "/api/v1/sites/shared-links",
          body: { site_id: site(), name: need(text(c.name), "name", op) },
        },
      };

    // goal
    case "goal.getAll":
      return {
        call: { method: "GET", path: "/api/v1/sites/goals", query: { site_id: site() } },
        list: { itemsKey: "goals", mode: "cursor" },
      };
    case "goal.findOrCreate": {
      const isEvent = c.goalType === "event";
      return {
        call: {
          method: "PUT",
          path: "/api/v1/sites/goals",
          body: compact({
            site_id: site(),
            goal_type: c.goalType,
            event_name: isEvent ? need(text(c.eventName), "eventName", op) : undefined,
            page_path: isEvent ? undefined : need(text(c.pagePath), "pagePath", op),
            display_name: text(c.displayName),
            custom_props: json(c.customProps, "customProps", "object"),
          }),
        },
      };
    }
    case "goal.delete":
      return {
        call: {
          method: "DELETE",
          path: `/api/v1/sites/goals/${id(c.goalId, "goalId", op)}`,
          body: { site_id: site() },
        },
      };

    // customProperty
    case "customProperty.getAll":
      return {
        call: { method: "GET", path: "/api/v1/sites/custom-props", query: { site_id: site() } },
        list: { itemsKey: "custom_properties", mode: "all" },
      };
    case "customProperty.create":
      return {
        call: {
          method: "PUT",
          path: "/api/v1/sites/custom-props",
          body: { site_id: site(), property: need(text(c.property), "property", op) },
        },
      };
    case "customProperty.delete":
      return {
        call: {
          method: "DELETE",
          path: `/api/v1/sites/custom-props/${id(c.property, "property", op)}`,
          body: { site_id: site() },
        },
      };

    // guest
    case "guest.getAll":
      return {
        call: { method: "GET", path: "/api/v1/sites/guests", query: { site_id: site() } },
        list: { itemsKey: "guests", mode: "cursor" },
      };
    case "guest.invite":
      return {
        call: {
          method: "PUT",
          path: "/api/v1/sites/guests",
          body: { site_id: site(), email: need(text(c.email), "email", op), role: c.role },
        },
      };
    case "guest.delete":
      return {
        call: {
          method: "DELETE",
          path: `/api/v1/sites/guests/${id(c.email, "email", op)}`,
          body: { site_id: site() },
        },
      };
  }
  throw new Error(`Unknown Plausible operation "${op}"`);
}
