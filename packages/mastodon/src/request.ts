// SPDX-License-Identifier: AGPL-3.0-only
import type { Call } from "./api";
import type { MastodonConfig } from "./config";

export type MastodonRequest = { call: Call };

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`Mastodon ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation).trim());

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** A body without the fields that are undefined or empty strings. */
const compact = (body: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(body).filter(([, value]) => value !== undefined && value !== ""),
  );

/** The Mastodon call for one operation, without the network. */
export function buildRequest(c: MastodonConfig): MastodonRequest {
  const op = `${c.resource}.${c.operation}`;

  switch (op) {
    case "status.create":
      return {
        call: {
          method: "POST",
          path: "/api/v1/statuses",
          body: compact({
            status: need(text(c.text), "text", op),
            visibility: c.visibility,
            spoiler_text: text(c.spoilerText),
            in_reply_to_id: text(c.inReplyToId),
            language: text(c.language),
            sensitive: c.sensitive ? true : undefined,
          }),
        },
      };
    case "status.get":
      return {
        call: { method: "GET", path: `/api/v1/statuses/${id(c.statusId, "statusId", op)}` },
      };
    case "status.delete":
      return {
        call: { method: "DELETE", path: `/api/v1/statuses/${id(c.statusId, "statusId", op)}` },
      };
    case "status.favourite":
      return {
        call: {
          method: "POST",
          path: `/api/v1/statuses/${id(c.statusId, "statusId", op)}/favourite`,
        },
      };
    case "status.boost":
      return {
        call: {
          method: "POST",
          path: `/api/v1/statuses/${id(c.statusId, "statusId", op)}/reblog`,
        },
      };
    case "status.unboost":
      return {
        call: {
          method: "POST",
          path: `/api/v1/statuses/${id(c.statusId, "statusId", op)}/unreblog`,
        },
      };

    case "timeline.home":
      return {
        call: { method: "GET", path: "/api/v1/timelines/home", query: { limit: c.limit } },
      };
    case "timeline.public":
      return {
        call: {
          method: "GET",
          path: "/api/v1/timelines/public",
          query: {
            limit: c.limit,
            local: c.local ? true : undefined,
            only_media: c.onlyMedia ? true : undefined,
          },
        },
      };

    case "account.verify":
      return { call: { method: "GET", path: "/api/v1/accounts/verify_credentials" } };
    case "account.get":
      return {
        call: { method: "GET", path: `/api/v1/accounts/${id(c.accountId, "accountId", op)}` },
      };
    case "account.search":
      return {
        call: {
          method: "GET",
          path: "/api/v1/accounts/search",
          query: {
            q: need(text(c.q), "q", op),
            limit: c.limit,
            resolve: c.resolve ? true : undefined,
          },
        },
      };

    case "search.query":
      return {
        call: {
          method: "GET",
          path: "/api/v2/search",
          query: {
            q: need(text(c.q), "q", op),
            type: c.type,
            limit: c.limit,
            resolve: c.resolve ? true : undefined,
          },
        },
      };
  }

  throw new Error(`Unknown Mastodon operation "${op}"`);
}
