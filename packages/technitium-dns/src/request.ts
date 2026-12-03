// SPDX-License-Identifier: AGPL-3.0-only
import type { TechnitiumDnsRequest } from "./api";
import type { TechnitiumDnsConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Technitium DNS ${operation} needs "${name}"`);
  return trimmed;
};

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The Technitium DNS API request for one operation, without the network. */
export function buildRequest(config: TechnitiumDnsConfig): TechnitiumDnsRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "zone.getAll":
      return {
        method: "GET",
        path: "/api/zones/list",
      };
    case "zone.create": {
      const query: Record<string, string | number | boolean | undefined> = {
        zone: need(config.zone, "zone", op),
        type: config.zoneType,
      };
      const primaryNameServerAddresses = optionalString(config.primaryNameServerAddresses);
      if (primaryNameServerAddresses !== undefined) {
        query.primaryNameServerAddresses = primaryNameServerAddresses;
      }
      return {
        method: "GET",
        path: "/api/zones/create",
        query,
      };
    }
    case "zone.getOptions":
      return {
        method: "GET",
        path: "/api/zones/options/get",
        query: {
          zone: need(config.zone, "zone", op),
          includeAvailableTsigKeyNames: true,
          includeAvailableCatalogZoneNames: true,
        },
      };
    case "zone.delete":
      return {
        method: "GET",
        path: "/api/zones/delete",
        query: {
          zone: need(config.zone, "zone", op),
        },
      };
    case "record.add": {
      const query: Record<string, string | number | boolean | undefined> = {
        domain: need(config.domain, "domain", op),
        type: config.recordType,
        overwrite: config.overwrite,
      };
      const recordZone = optionalString(config.recordZone);
      const comments = optionalString(config.comments);
      const ipAddress = optionalString(config.ipAddress);
      const cname = optionalString(config.cname);
      const nameServer = optionalString(config.nameServer);
      const ptrName = optionalString(config.ptrName);
      const exchange = optionalString(config.exchange);
      const text = optionalString(config.text);
      if (recordZone !== undefined) query.zone = recordZone;
      if (config.ttl !== undefined) query.ttl = config.ttl;
      if (comments !== undefined) query.comments = comments;
      if (ipAddress !== undefined) query.ipAddress = ipAddress;
      if (cname !== undefined) query.cname = cname;
      if (nameServer !== undefined) query.nameServer = nameServer;
      if (ptrName !== undefined) query.ptrName = ptrName;
      if (exchange !== undefined) query.exchange = exchange;
      if (config.preference !== undefined) query.preference = config.preference;
      if (text !== undefined) query.text = text;
      return {
        method: "GET",
        path: "/api/zones/records/add",
        query,
      };
    }
    case "record.getMany": {
      const query: Record<string, string | number | boolean | undefined> = {
        domain: need(config.domain, "domain", op),
        listZone: config.listZone,
      };
      const recordZone = optionalString(config.recordZone);
      if (recordZone !== undefined) query.zone = recordZone;
      return {
        method: "GET",
        path: "/api/zones/records/get",
        query,
      };
    }
  }

  throw new Error(`Unknown Technitium DNS operation "${op}"`);
}
