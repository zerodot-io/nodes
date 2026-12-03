// SPDX-License-Identifier: AGPL-3.0-only
import type { SigNozRequest } from "./api";
import type { SigNozConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`SigNoz ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The SigNoz API request for one operation, without the network. */
export function buildRequest(config: SigNozConfig): SigNozRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "dashboard.list": {
      const query: Record<string, string | number | boolean | undefined> = {};
      const search = optionalString(config.query);
      if (search !== undefined) query.query = search;
      if (config.limit !== undefined) query.limit = config.limit;
      if (config.offset !== undefined) query.offset = config.offset;
      return { method: "GET", path: "/api/v2/dashboards", query };
    }
    case "dashboard.get":
      return {
        method: "GET",
        path: `/api/v2/dashboards/${id(config.dashboardId, "dashboardId", op)}`,
      };
    case "alertRule.list": {
      const query: Record<string, string | number | boolean | undefined> = {};
      const search = optionalString(config.query);
      if (search !== undefined) query.query = search;
      if (config.limit !== undefined) query.limit = config.limit;
      if (config.offset !== undefined) query.offset = config.offset;
      return { method: "GET", path: "/api/v3/rules", query };
    }
    case "alertRule.get":
      return {
        method: "GET",
        path: `/api/v2/rules/${id(config.alertRuleId, "alertRuleId", op)}`,
      };
    case "query.run": {
      if (config.startMs === undefined) throw new Error(`SigNoz ${op} needs "startMs"`);
      if (config.endMs === undefined) throw new Error(`SigNoz ${op} needs "endMs"`);
      if (!config.requestType) throw new Error(`SigNoz ${op} needs "requestType"`);
      if (!config.compositeQuery) throw new Error(`SigNoz ${op} needs "compositeQuery"`);
      const body: Record<string, unknown> = {
        start: config.startMs,
        end: config.endMs,
        requestType: config.requestType,
        compositeQuery: config.compositeQuery,
      };
      const schemaVersion = optionalString(config.schemaVersion);
      if (schemaVersion !== undefined) body.schemaVersion = schemaVersion;
      if (config.variables) body.variables = config.variables;
      return { method: "POST", path: "/api/v5/query_range", body };
    }
  }

  throw new Error(`Unknown SigNoz operation "${op}"`);
}
