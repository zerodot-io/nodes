// SPDX-License-Identifier: AGPL-3.0-only
import type { PiholeRequest } from "./api";
import type { PiholeConfig } from "./config";

/** The Pi-hole API request for one operation, without the network. */
export function buildRequest(config: PiholeConfig): PiholeRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "stats.getSummary":
      return { method: "GET", path: "/api/stats/summary" };
    case "stats.getRecentBlocked":
      return {
        method: "GET",
        path: "/api/stats/recent_blocked",
        query: config.count !== undefined ? { count: config.count } : undefined,
      };
    case "blocking.getStatus":
      return { method: "GET", path: "/api/dns/blocking" };
    case "blocking.enable":
      return { method: "POST", path: "/api/dns/blocking", body: { blocking: true } };
    case "blocking.disable":
      return {
        method: "POST",
        path: "/api/dns/blocking",
        body:
          config.timer !== undefined
            ? { blocking: false, timer: config.timer }
            : { blocking: false },
      };
    case "queries.getRecent":
      return {
        method: "GET",
        path: "/api/queries",
        query: config.length !== undefined ? { length: config.length } : undefined,
      };
  }

  throw new Error(`Unknown Pi-hole operation "${op}"`);
}
