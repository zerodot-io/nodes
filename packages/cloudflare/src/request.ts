// SPDX-License-Identifier: AGPL-3.0-only
import type { CloudflareRequest } from "./api";
import type { CloudflareConfig } from "./config";

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = text(value);
  if (!trimmed) throw new Error(`Cloudflare ${operation} needs "${name}"`);
  return trimmed;
};

const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

/** The Cloudflare API request for one operation, without the network. */
export function buildRequest(config: CloudflareConfig): CloudflareRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "zone.list":
      return {
        method: "GET",
        path: "/zones",
        query: { page: config.page, per_page: config.perPage },
      };
    case "zone.get":
      return {
        method: "GET",
        path: `/zones/${id(config.zoneId, "zoneId", op)}`,
      };
    case "dnsRecord.list":
      return {
        method: "GET",
        path: `/zones/${id(config.zoneId, "zoneId", op)}/dns_records`,
        query: { page: config.page, per_page: config.perPage },
      };
    case "dnsRecord.create": {
      const body: Record<string, unknown> = {
        type: need(config.recordType, "recordType", op),
        name: need(config.name, "name", op),
        content: need(config.content, "content", op),
      };
      if (config.ttl !== undefined) body.ttl = config.ttl;
      if (config.proxied !== undefined) body.proxied = config.proxied;
      return {
        method: "POST",
        path: `/zones/${id(config.zoneId, "zoneId", op)}/dns_records`,
        body,
      };
    }
    case "dnsRecord.update": {
      const body: Record<string, unknown> = {};
      const recordType = text(config.recordType);
      const name = text(config.name);
      const content = text(config.content);
      if (recordType) body.type = recordType;
      if (name) body.name = name;
      if (content) body.content = content;
      if (config.ttl !== undefined) body.ttl = config.ttl;
      if (config.proxied !== undefined) body.proxied = config.proxied;
      return {
        method: "PATCH",
        path: `/zones/${id(config.zoneId, "zoneId", op)}/dns_records/${id(config.recordId, "recordId", op)}`,
        body,
      };
    }
    case "dnsRecord.delete":
      return {
        method: "DELETE",
        path: `/zones/${id(config.zoneId, "zoneId", op)}/dns_records/${id(config.recordId, "recordId", op)}`,
      };
  }

  throw new Error(`Unknown Cloudflare operation "${op}"`);
}
