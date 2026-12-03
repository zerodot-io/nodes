// SPDX-License-Identifier: AGPL-3.0-only
import type { BitwardenRequest } from "./api";
import type { BitwardenConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Bitwarden ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The Bitwarden API request for one operation, without the network. */
export function buildRequest(config: BitwardenConfig): BitwardenRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "collection.list": {
      const continuationToken = optionalString(config.continuationToken);
      return {
        method: "GET",
        path: "/public/collections",
        query: continuationToken ? { continuationToken } : undefined,
      };
    }
    case "collection.get":
      return {
        method: "GET",
        path: `/public/collections/${id(config.collectionId, "collectionId", op)}`,
      };
    case "member.list": {
      const continuationToken = optionalString(config.continuationToken);
      return {
        method: "GET",
        path: "/public/members",
        query: continuationToken ? { continuationToken } : undefined,
      };
    }
    case "group.list": {
      const continuationToken = optionalString(config.continuationToken);
      return {
        method: "GET",
        path: "/public/groups",
        query: continuationToken ? { continuationToken } : undefined,
      };
    }
    case "event.list": {
      const query: Record<string, string | undefined> = {};
      const start = optionalString(config.start);
      const end = optionalString(config.end);
      const continuationToken = optionalString(config.continuationToken);
      if (start !== undefined) query.start = start;
      if (end !== undefined) query.end = end;
      if (continuationToken !== undefined) query.continuationToken = continuationToken;
      return {
        method: "GET",
        path: "/public/events",
        query: Object.keys(query).length > 0 ? query : undefined,
      };
    }
  }

  throw new Error(`Unknown Bitwarden operation "${op}"`);
}
