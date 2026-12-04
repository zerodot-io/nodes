// SPDX-License-Identifier: AGPL-3.0-only
import type { BitlyRequest } from "./api";
import type { BitlyConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Bitly ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

/** A bitlink ID is domain/hash and the slash is part of the path. A scheme such as https:// is removed. */
const bitlinkId = (value: string | undefined, operation: string): string => {
  const trimmed = need(value, "bitlink", operation).replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  const parts = trimmed.split("/").filter(Boolean);
  if (parts.length < 2) {
    throw new Error(`Bitly ${operation} needs "bitlink" in domain/hash format`);
  }
  return parts.map(encodeURIComponent).join("/");
};

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The Bitly API request for one operation, without the network. */
export function buildRequest(config: BitlyConfig): BitlyRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "bitlink.create": {
      const body: Record<string, unknown> = {
        long_url: need(config.longUrl, "longUrl", op),
      };
      const domain = optionalString(config.domain);
      const groupGuid = optionalString(config.groupGuid);
      const title = optionalString(config.title);
      if (domain !== undefined) body.domain = domain;
      if (groupGuid !== undefined) body.group_guid = groupGuid;
      if (title !== undefined) body.title = title;
      if (config.tags?.length) body.tags = config.tags;
      return {
        method: "POST",
        path: "/v4/bitlinks",
        body,
      };
    }
    case "bitlink.get":
      return {
        method: "GET",
        path: `/v4/bitlinks/${bitlinkId(config.bitlink, op)}`,
      };
    case "bitlink.update": {
      const body: Record<string, unknown> = {};
      const longUrl = optionalString(config.longUrl);
      const title = optionalString(config.title);
      if (longUrl !== undefined) body.long_url = longUrl;
      if (title !== undefined) body.title = title;
      if (config.tags !== undefined) body.tags = config.tags;
      if (config.archived !== undefined) body.archived = config.archived;
      return {
        method: "PATCH",
        path: `/v4/bitlinks/${bitlinkId(config.bitlink, op)}`,
        body,
      };
    }
    case "bitlink.getMany": {
      const query: Record<string, string | number | boolean | undefined> = {
        archived: config.archivedFilter,
      };
      const searchAfter = optionalString(config.searchAfter);
      const q = optionalString(config.query);
      if (config.size !== undefined) query.size = config.size;
      if (searchAfter !== undefined) query.search_after = searchAfter;
      if (q !== undefined) query.query = q;
      return {
        method: "GET",
        path: `/v4/groups/${id(config.groupGuid, "groupGuid", op)}/bitlinks`,
        query,
      };
    }
    case "bitlink.getClicksSummary": {
      const query: Record<string, string | number | boolean | undefined> = {
        unit: config.unit,
        units: config.units,
      };
      const unitReference = optionalString(config.unitReference);
      if (unitReference !== undefined) query.unit_reference = unitReference;
      return {
        method: "GET",
        path: `/v4/bitlinks/${bitlinkId(config.bitlink, op)}/clicks/summary`,
        query,
      };
    }
  }

  throw new Error(`Unknown Bitly operation "${op}"`);
}
