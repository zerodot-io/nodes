// SPDX-License-Identifier: AGPL-3.0-only
import { XMLParser } from "fast-xml-parser";
import type { SubstackConfig } from "./config";

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const xmlParser = new XMLParser({
  removeNSPrefix: true,
  parseTagValue: false,
  ignoreAttributes: true,
  trimValues: true,
});

export class SubstackError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "SubstackError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  401: "The publication feed is not publicly accessible",
  403: "The publication feed is not publicly accessible",
  404: "Substack did not find the publication or its RSS feed. Check the publication URL",
  429: "Substack rate limited the request. Try again later",
};

/** Normalizes a publication URL or domain into an https URL with no trailing slash. */
export function parsePublicationUrl(raw: unknown): string {
  const value = text(raw);
  if (!value) throw new Error('"publicationUrl" is required');

  const withProtocol = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(value) ? value : `https://${value}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    throw new Error('"publicationUrl" is not a valid address');
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error('"publicationUrl" must start with http:// or https://');
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, "");
}

/** The public RSS feed URL for a publication. */
export function feedUrl(publicationUrl: string): string {
  return publicationUrl.endsWith("/feed") ? publicationUrl : `${publicationUrl}/feed`;
}

export function substackErrorOf(action: string, status: number, detail?: string): SubstackError {
  const parts = [`Substack ${action} failed (${status})`];
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new SubstackError(parts.join(". "), status);
}

function htmlToText(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function snippetOf(value: string | undefined, max = 280): string | undefined {
  if (!value) return undefined;
  const plain = htmlToText(value);
  if (!plain) return undefined;
  if (plain.length <= max) return plain;
  return `${plain.slice(0, max - 1).trimEnd()}…`;
}

function itemsOf(channel: Record<string, unknown>): Record<string, unknown>[] {
  const item = channel.item;
  if (Array.isArray(item)) return item.filter(isRecord);
  if (isRecord(item)) return [item];
  return [];
}

function guidOf(item: Record<string, unknown>): string | undefined {
  const guid = item.guid;
  if (typeof guid === "string") return text(guid);
  if (isRecord(guid)) return text(guid["#text"]) ?? text(guid.text);
  return undefined;
}

function imageOf(channel: Record<string, unknown>): string | undefined {
  const image = channel.image;
  if (typeof image === "string") return text(image);
  if (isRecord(image)) return text(image.url) ?? text(image.href) ?? text(image.link);
  return undefined;
}

function authorOf(record: Record<string, unknown>): string | undefined {
  return text(record.creator) ?? text(record.author) ?? text(record.managingEditor);
}

export type SubstackPublication = {
  title: string | undefined;
  description: string | undefined;
  link: string | undefined;
  author: string | undefined;
  image: string | undefined;
  feedUrl: string;
};

export type SubstackPost = {
  title: string | undefined;
  link: string | undefined;
  guid: string | undefined;
  pubDate: string | undefined;
  author: string | undefined;
  description: string | undefined;
  contentSnippet: string | undefined;
};

export type SubstackFeed = {
  publication: SubstackPublication;
  posts: SubstackPost[];
};

/** Parses Substack RSS XML into publication metadata and posts. */
export function parseSubstackFeed(xml: string, sourceFeedUrl: string): SubstackFeed {
  let parsed: unknown;
  try {
    parsed = xmlParser.parse(xml);
  } catch {
    throw new SubstackError("Substack feed is not valid XML");
  }

  const rss = isRecord(parsed) ? parsed.rss : undefined;
  const channelRaw = isRecord(rss) ? rss.channel : isRecord(parsed) ? parsed.channel : undefined;
  if (!isRecord(channelRaw)) {
    throw new SubstackError("Substack feed is missing an RSS channel");
  }
  const channel = channelRaw;

  const publication: SubstackPublication = {
    title: text(channel.title),
    description: text(channel.description),
    link: text(channel.link),
    author: authorOf(channel),
    image: imageOf(channel),
    feedUrl: sourceFeedUrl,
  };

  const posts = itemsOf(channel).map((item): SubstackPost => {
    const description = text(item.description);
    const content = text(item.encoded) ?? text(item.content) ?? description;
    return {
      title: text(item.title),
      link: text(item.link),
      guid: guidOf(item),
      pubDate: text(item.pubDate),
      author: authorOf(item),
      description,
      contentSnippet: snippetOf(content),
    };
  });

  return { publication, posts };
}

/** Fetches and parses a Substack publication RSS feed. */
export async function fetchSubstackFeed(
  publicationUrl: string,
  options: CallOptions,
): Promise<SubstackFeed> {
  const url = feedUrl(parsePublicationUrl(publicationUrl));
  const response = await fetch(url, {
    method: "GET",
    headers: {
      accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
      "user-agent": "zerodot",
    },
    redirect: "follow",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });

  const body = await response.text();
  if (!response.ok) {
    const detail = snippetOf(body, 160);
    throw substackErrorOf("feed request", response.status, detail);
  }

  return parseSubstackFeed(body, url);
}

/** Runs a Substack config and returns the operation result. */
export async function runSubstack(config: SubstackConfig, options: CallOptions): Promise<unknown> {
  const feed = await fetchSubstackFeed(config.publicationUrl, options);

  const op = `${config.resource}.${config.operation}`;
  switch (op) {
    case "publication.get":
      return feed.publication;
    case "post.getMany":
      return { posts: feed.posts.slice(0, config.limit), feedUrl: feed.publication.feedUrl };
  }

  throw new Error(`Unknown Substack operation "${op}"`);
}
