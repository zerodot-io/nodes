// SPDX-License-Identifier: AGPL-3.0-only
import type { Call } from "./api";
import type { SimpleAnalyticsConfig } from "./config";

export type SimpleAnalyticsRequest = {
  call: Call;
  /** How to shape the answer. */
  shape: "object" | "ndjson" | "text" | "websites";
};

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`Simple Analytics ${operation} needs "${name}"`);
  }
  return value;
};

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The metadata filters as `metadata.<key>` query items. */
function metadataQuery(value: string | undefined): Record<string, string> {
  if (!value?.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('"metadata" must be JSON');
  }
  if (!isObject(parsed)) throw new Error('"metadata" must be a JSON object');
  return Object.fromEntries(
    Object.entries(parsed).map(([key, v]) => [`metadata.${key}`, String(v)]),
  );
}

/** A hostname is a path part. It is encoded so it cannot change the path. */
const hostOf = (value: string | undefined, operation: string): string =>
  encodeURIComponent(need(value, "hostname", operation).trim());

/** The path of a page, with each part encoded. */
const pathOf = (value: string | undefined): string =>
  (value ?? "")
    .split("/")
    .filter(Boolean)
    .map((part) => `/${encodeURIComponent(part)}`)
    .join("");

/** The Simple Analytics call for one operation, without the network. */
export function buildRequest(c: SimpleAnalyticsConfig): SimpleAnalyticsRequest {
  const op = `${c.resource}.${c.operation}`;

  switch (op) {
    case "stats.get":
    case "stats.getEvents": {
      const events = c.operation === "getEvents";
      const f = c.filters;
      return {
        call: {
          method: "GET",
          path: `/${hostOf(c.hostname, op)}${pathOf(c.path)}.json`,
          query: {
            version: 6,
            fields: events ? undefined : text(c.fields),
            events: events ? need(text(c.events), "events", op) : undefined,
            start: text(c.start),
            end: text(c.end),
            timezone: text(c.timezone),
            interval: events ? undefined : c.interval,
            info: c.info,
            limit: c.statsLimit,
            page: text(f.page),
            pages: text(f.pages),
            country: text(f.country),
            referrer: text(f.referrer),
            utm_source: text(f.utm_source),
            utm_medium: text(f.utm_medium),
            utm_campaign: text(f.utm_campaign),
            utm_content: text(f.utm_content),
            utm_term: text(f.utm_term),
            browser_name: text(f.browser_name),
            os_name: text(f.os_name),
            device_type: f.device_type,
            ...metadataQuery(f.metadata),
          },
        },
        shape: "object",
      };
    }

    case "export.getDataPoints": {
      const text_ = c.format !== "json" && c.format !== "ndjson";
      return {
        call: {
          method: "GET",
          path: "/api/export/datapoints",
          query: {
            version: 6,
            hostname: need(text(c.hostname), "hostname", op),
            start: text(c.start),
            end: text(c.end),
            timezone: text(c.timezone),
            fields: text(c.fields),
            type: c.exportType,
            format: c.format,
            robots: c.robots,
          },
          admin: true,
          text: true,
        },
        shape: text_ ? "text" : c.format === "ndjson" ? "ndjson" : "object",
      };
    }

    case "website.getAll":
      return { call: { method: "GET", path: "/api/websites", admin: true }, shape: "websites" };

    case "website.add": {
      const body: Record<string, unknown> = {
        hostname: need(text(c.hostname), "hostname", op),
        isPublic: c.isPublic,
      };
      const timezone = text(c.timezone);
      if (timezone) body.timezone = timezone;
      const label = text(c.label);
      if (label) body.label = label;
      return {
        call: { method: "POST", path: "/api/websites/add", body, admin: true },
        shape: "object",
      };
    }

    default:
      throw new Error(`Simple Analytics does not know the operation "${op}"`);
  }
}
