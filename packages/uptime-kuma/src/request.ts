// SPDX-License-Identifier: AGPL-3.0-only
import type { UKRequest } from "./api";
import type { UKConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Uptime Kuma ${operation} needs "${name}"`);
  return trimmed;
};

/** A value goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

/** The Uptime Kuma API request for one operation, without the network. */
export function buildRequest(config: UKConfig): UKRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "statusPage.get":
      return {
        method: "GET",
        path: `/api/status-page/${id(config.slug, "slug", op)}`,
      };
    case "statusPage.getHeartbeat":
      return {
        method: "GET",
        path: `/api/status-page/heartbeat/${id(config.slug, "slug", op)}`,
      };
    case "push.send": {
      const msg = config.msg?.trim();
      return {
        method: "GET",
        path: `/api/push/${id(config.pushToken, "pushToken", op)}`,
        query: {
          status: config.status,
          ...(msg ? { msg } : {}),
          ...(config.ping !== undefined ? { ping: config.ping } : {}),
        },
      };
    }
  }

  throw new Error(`Unknown Uptime Kuma operation "${op}"`);
}
