// SPDX-License-Identifier: AGPL-3.0-only
import type { DiscourseRequest } from "./api";
import type { DiscourseConfig } from "./config";

const needString = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Discourse ${operation} needs "${name}"`);
  return trimmed;
};

const needNumber = (value: number | undefined, name: string, operation: string): number => {
  if (value === undefined) throw new Error(`Discourse ${operation} needs "${name}"`);
  return value;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const pathId = (value: number | undefined, name: string, operation: string): string =>
  encodeURIComponent(String(needNumber(value, name, operation)));

const pathUsername = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(needString(value, name, operation));

function tagsOf(value: string | undefined): string[] | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const tags = trimmed
    .split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag !== "");
  return tags.length > 0 ? tags : undefined;
}

/** The Discourse API request for one operation, without the network. */
export function buildRequest(config: DiscourseConfig): DiscourseRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "topic.create": {
      const body: Record<string, unknown> = {
        title: needString(config.title, "title", op),
        raw: needString(config.raw, "raw", op),
      };
      if (config.category !== undefined) body.category = config.category;
      const tags = tagsOf(config.tags);
      if (tags !== undefined) body.tags = tags;
      return {
        method: "POST",
        path: "/posts.json",
        body,
      };
    }
    case "topic.get":
      return {
        method: "GET",
        path: `/t/${pathId(config.topicId, "topicId", op)}.json`,
      };
    case "topic.listLatest":
      return {
        method: "GET",
        path: "/latest.json",
      };
    case "post.create":
      return {
        method: "POST",
        path: "/posts.json",
        body: {
          topic_id: needNumber(config.topicId, "topicId", op),
          raw: needString(config.raw, "raw", op),
        },
      };
    case "user.get":
      return {
        method: "GET",
        path: `/u/${pathUsername(config.username, "username", op)}.json`,
      };
  }

  throw new Error(`Unknown Discourse operation "${op}"`);
}
