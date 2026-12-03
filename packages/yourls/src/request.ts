// SPDX-License-Identifier: AGPL-3.0-only
import type { YourlsRequest } from "./api";
import type { YourlsConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`YOURLS ${operation} needs "${name}"`);
  return trimmed;
};

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The YOURLS API request for one operation, without the network. */
export function buildRequest(config: YourlsConfig): YourlsRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "url.shorten": {
      const params: Record<string, string | undefined> = {
        url: need(config.url, "url", op),
      };
      const keyword = optionalString(config.keyword);
      const title = optionalString(config.title);
      if (keyword !== undefined) params.keyword = keyword;
      if (title !== undefined) params.title = title;
      return { action: "shorturl", params };
    }
    case "url.expand":
      return {
        action: "expand",
        params: { shorturl: need(config.shorturl, "shorturl", op) },
      };
    case "url.stats":
      return {
        action: "url-stats",
        params: { shorturl: need(config.shorturl, "shorturl", op) },
      };
    case "db.stats":
      return { action: "db-stats" };
  }

  throw new Error(`Unknown YOURLS operation "${op}"`);
}
