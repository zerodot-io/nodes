// SPDX-License-Identifier: AGPL-3.0-only
import { type BlueskyCall, POST_COLLECTION, parseAtUri } from "./api";
import type { BlueskyConfig } from "./config";

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const need = (value: string | undefined, name: string, op: string): string => {
  const trimmed = text(value);
  if (!trimmed) throw new Error(`"${name}" is needed to ${op}`);
  return trimmed;
};

const list = (value: string | undefined): string[] | undefined => {
  const items = value
    ?.split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items && items.length > 0 ? items : undefined;
};

function replyRef(config: BlueskyConfig) {
  const uri = text(config.replyToUri);
  const cid = text(config.replyToCid);
  const rootUri = text(config.replyRootUri);
  const rootCid = text(config.replyRootCid);

  if ((rootUri && !rootCid) || (!rootUri && rootCid)) {
    throw new Error("replyRootUri and replyRootCid must be set together");
  }
  if (!uri && !cid) {
    if (rootUri || rootCid) {
      throw new Error("replyToUri and replyToCid are required when setting a reply root");
    }
    return undefined;
  }
  if (!uri || !cid) throw new Error("replyToUri and replyToCid must be set together");

  const parent = { uri, cid };
  const root = rootUri && rootCid ? { uri: rootUri, cid: rootCid } : parent;
  return { root, parent };
}

/** The XRPC call for one operation. */
export function buildRequest(config: BlueskyConfig, did: string): BlueskyCall {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "post.create": {
      const record: Record<string, unknown> = {
        $type: POST_COLLECTION,
        text: need(config.text, "text", op),
        createdAt: new Date().toISOString(),
      };
      const langs = list(config.langs);
      if (langs) record.langs = langs;
      const reply = replyRef(config);
      if (reply) record.reply = reply;
      return {
        method: "POST",
        path: "/xrpc/com.atproto.repo.createRecord",
        body: {
          repo: did,
          collection: POST_COLLECTION,
          record,
        },
      };
    }

    case "post.get": {
      const uri = need(config.uri, "uri", op);
      return {
        method: "GET",
        path: "/xrpc/app.bsky.feed.getPosts",
        query: { uris: [uri] },
      };
    }

    case "post.delete": {
      const uri = need(config.uri, "uri", op);
      const parsed = parseAtUri(uri);
      if (parsed.collection !== POST_COLLECTION) {
        throw new Error(`The URI must reference a ${POST_COLLECTION} record`);
      }
      return {
        method: "POST",
        path: "/xrpc/com.atproto.repo.deleteRecord",
        body: {
          repo: did,
          collection: POST_COLLECTION,
          rkey: parsed.rkey,
        },
      };
    }

    case "post.list":
      return {
        method: "GET",
        path: "/xrpc/app.bsky.feed.getAuthorFeed",
        query: {
          actor: need(config.actor, "actor", op),
          limit: String(config.limit),
          cursor: text(config.cursor),
        },
      };

    case "profile.get":
      return {
        method: "GET",
        path: "/xrpc/app.bsky.actor.getProfile",
        query: { actor: need(config.actor, "actor", op) },
      };

    case "search.posts":
      return {
        method: "GET",
        path: "/xrpc/app.bsky.feed.searchPosts",
        query: {
          q: need(config.q, "q", op),
          limit: String(config.limit),
          cursor: text(config.cursor),
        },
      };

    case "timeline.get":
      return {
        method: "GET",
        path: "/xrpc/app.bsky.feed.getTimeline",
        query: {
          limit: String(config.limit),
          cursor: text(config.cursor),
        },
      };
  }

  throw new Error(`Unknown Bluesky operation "${op}"`);
}
