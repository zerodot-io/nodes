// SPDX-License-Identifier: AGPL-3.0-only
import type { TailscaleRequest } from "./api";
import type { TailscaleConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Tailscale ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

/** The Tailscale API request for one operation, without the network. */
export function buildRequest(config: TailscaleConfig, tailnet: string): TailscaleRequest {
  const op = `${config.resource}.${config.operation}`;
  const tailnetPath = encodeURIComponent(need(tailnet, "tailnet", op));

  switch (op) {
    case "device.list":
      return {
        method: "GET",
        path: `/api/v2/tailnet/${tailnetPath}/devices`,
      };
    case "device.get":
      return {
        method: "GET",
        path: `/api/v2/device/${id(config.deviceId, "deviceId", op)}`,
      };
    case "device.authorize":
      return {
        method: "POST",
        path: `/api/v2/device/${id(config.deviceId, "deviceId", op)}/authorized`,
        body: { authorized: true },
      };
    case "device.delete":
      return {
        method: "DELETE",
        path: `/api/v2/device/${id(config.deviceId, "deviceId", op)}`,
      };
    case "dns.getNameservers":
      return {
        method: "GET",
        path: `/api/v2/tailnet/${tailnetPath}/dns/nameservers`,
      };
  }

  throw new Error(`Unknown Tailscale operation "${op}"`);
}
