// SPDX-License-Identifier: AGPL-3.0-only
import type { LinkedInRequest } from "./api";
import type { LinkedInConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`LinkedIn ${operation} needs "${name}"`);
  return trimmed;
};

/** The LinkedIn API request for one operation, without the network. */
export function buildRequest(config: LinkedInConfig): LinkedInRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "post.create":
      return {
        method: "POST",
        path: "/v2/ugcPosts",
        body: {
          author: need(config.author, "author", op),
          lifecycleState: "PUBLISHED",
          specificContent: {
            "com.linkedin.ugc.ShareContent": {
              shareCommentary: { text: need(config.text, "text", op) },
              shareMediaCategory: "NONE",
            },
          },
          visibility: {
            "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC",
          },
        },
      };
    case "post.delete":
      return {
        method: "DELETE",
        path: `/v2/ugcPosts/${encodeURIComponent(need(config.postUrn, "postUrn", op))}`,
      };
    case "user.getMe":
      return {
        method: "GET",
        path: "/v2/userinfo",
      };
  }

  throw new Error(`Unknown LinkedIn operation "${op}"`);
}
