// SPDX-License-Identifier: AGPL-3.0-only
import type { XRequest } from "./api";
import type { XConfig } from "./config";

const TWEET_FIELDS = "created_at,author_id,public_metrics,text";
const USER_FIELDS = "created_at,description,public_metrics,profile_image_url,username,name";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`X ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

/** The X API request for one operation, without the network. */
export function buildRequest(config: XConfig): XRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "post.create":
      return {
        method: "POST",
        path: "/2/tweets",
        body: { text: need(config.text, "text", op) },
      };
    case "post.delete":
      return {
        method: "DELETE",
        path: `/2/tweets/${id(config.postId, "postId", op)}`,
      };
    case "post.get":
      return {
        method: "GET",
        path: `/2/tweets/${id(config.postId, "postId", op)}`,
        query: { "tweet.fields": TWEET_FIELDS },
      };
    case "user.getByUsername":
      return {
        method: "GET",
        path: `/2/users/by/username/${id(config.username, "username", op)}`,
        query: { "user.fields": USER_FIELDS },
      };
    case "user.getMe":
      return {
        method: "GET",
        path: "/2/users/me",
        query: { "user.fields": USER_FIELDS },
      };
    case "search.recent": {
      const nextToken = config.nextToken?.trim();
      return {
        method: "GET",
        path: "/2/tweets/search/recent",
        query: {
          query: need(config.query, "query", op),
          max_results: config.maxResults,
          ...(nextToken ? { next_token: nextToken } : {}),
          "tweet.fields": TWEET_FIELDS,
        },
      };
    }
  }

  throw new Error(`Unknown X operation "${op}"`);
}
