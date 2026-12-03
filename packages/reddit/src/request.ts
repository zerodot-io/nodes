// SPDX-License-Identifier: AGPL-3.0-only
import type { RedditRequest } from "./api";
import type { RedditConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Reddit ${operation} needs "${name}"`);
  return trimmed;
};

/** A value goes in a path. It is encoded so it cannot change the path. */
const part = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const postName = (value: string | undefined, operation: string): string => {
  const id = need(value, "postId", operation);
  return id.startsWith("t3_") ? id : `t3_${id}`;
};

/** The Reddit API request for one operation, without the network. */
export function buildRequest(config: RedditConfig): RedditRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "post.create": {
      const kind = config.kind;
      const form: Record<string, string | undefined> = {
        api_type: "json",
        sr: need(config.subreddit, "subreddit", op),
        title: need(config.title, "title", op),
        kind,
      };
      if (kind === "link") {
        form.url = need(config.url, "url", op);
      } else {
        const text = config.text?.trim();
        if (text) form.text = text;
      }
      return {
        method: "POST",
        path: "/api/submit",
        form,
      };
    }
    case "post.get":
      return {
        method: "GET",
        path: "/api/info",
        query: { id: postName(config.postId, op) },
      };
    case "search.list":
      return {
        method: "GET",
        path: "/search",
        query: {
          q: need(config.query, "query", op),
          limit: config.limit,
          sort: config.sort,
          t: config.time,
          type: "link",
        },
      };
    case "subreddit.get":
      return {
        method: "GET",
        path: `/r/${part(config.subreddit, "subreddit", op)}/about`,
      };
    case "user.getMe":
      return {
        method: "GET",
        path: "/api/v1/me",
      };
  }

  throw new Error(`Unknown Reddit operation "${op}"`);
}
