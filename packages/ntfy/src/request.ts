// SPDX-License-Identifier: AGPL-3.0-only
import type { NtfyRequest } from "./api";
import type { NtfyConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`ntfy ${operation} needs "${name}"`);
  return trimmed;
};

/** A topic goes in a path. It is encoded so it cannot change the path. */
const topicOf = (value: string | undefined, operation: string): string =>
  encodeURIComponent(need(value, "topic", operation));

function tagsOf(value: string | undefined): string[] | undefined {
  const tags = value
    ?.split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag !== "");
  return tags && tags.length > 0 ? tags : undefined;
}

/** The ntfy API request for one operation, without the network. */
export function buildRequest(config: NtfyConfig): NtfyRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "message.publish": {
      const title = config.title?.trim();
      const tags = tagsOf(config.tags);
      return {
        method: "POST",
        path: "/",
        body: {
          topic: need(config.topic, "topic", op),
          message: need(config.message, "message", op),
          priority: config.priority,
          ...(title ? { title } : {}),
          ...(tags ? { tags } : {}),
        },
      };
    }
    case "message.get":
      return {
        method: "GET",
        path: `/${topicOf(config.topic, op)}/json`,
        query: {
          poll: 1,
          since: config.since,
          limit: config.limit,
        },
      };
  }

  throw new Error(`Unknown ntfy operation "${op}"`);
}
