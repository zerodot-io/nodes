// SPDX-License-Identifier: AGPL-3.0-only
import type { MediumRequest } from "./api";
import type { MediumConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Medium ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const tagsOf = (value: string | undefined): string[] | undefined => {
  const tags = value
    ?.split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
  // Medium uses only the first three tags, so the node sends only those.
  return tags && tags.length > 0 ? tags.slice(0, 3) : undefined;
};

/** The Medium API request for one operation, without the network. */
export function buildRequest(config: MediumConfig): MediumRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "user.getMe":
      return {
        method: "GET",
        path: "/v1/me",
      };
    case "publication.list":
      return {
        method: "GET",
        path: `/v1/users/${id(config.userId, "userId", op)}/publications`,
      };
    case "publication.getContributors":
      return {
        method: "GET",
        path: `/v1/publications/${id(config.publicationId, "publicationId", op)}/contributors`,
      };
    case "post.create": {
      const publicationId = optionalString(config.publicationId);
      const path = publicationId
        ? `/v1/publications/${encodeURIComponent(publicationId)}/posts`
        : `/v1/users/${id(config.userId, "userId", op)}/posts`;
      const body: Record<string, unknown> = {
        title: need(config.title, "title", op),
        contentFormat: config.contentFormat,
        content: need(config.content, "content", op),
        publishStatus: config.publishStatus,
        license: config.license,
        notifyFollowers: config.notifyFollowers,
      };
      const tags = tagsOf(config.tags);
      const canonicalUrl = optionalString(config.canonicalUrl);
      if (tags !== undefined) body.tags = tags;
      if (canonicalUrl !== undefined) body.canonicalUrl = canonicalUrl;
      return {
        method: "POST",
        path,
        body,
      };
    }
  }

  throw new Error(`Unknown Medium operation "${op}"`);
}
