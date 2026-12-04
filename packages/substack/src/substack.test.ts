// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { feedUrl, parsePublicationUrl, parseSubstackFeed } from "./api";
import { substackConfig } from "./config";
import { credentialTypes, nodes } from "./index";

const signal = new AbortController().signal;

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; text?: string };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const body = answer.text ?? (answer.status === 204 ? "" : JSON.stringify(answer.body ?? {}));
    return new Response(answer.status === 204 ? null : body, {
      status: answer.status ?? 200,
    });
  });
  return calls;
}

const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>) => {
  const definition = def("substack.api");
  return await definition.run({
    config: definition.config.parse(config),
    input: null,
    credential: null,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

afterEach(() => mock.restoreAll());

const FEED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>Example Publication</title>
    <description>Thoughts on building things.</description>
    <link>https://example.substack.com</link>
    <image>
      <url>https://example.substack.com/image.png</url>
    </image>
    <dc:creator>Example Author</dc:creator>
    <item>
      <title>First Post</title>
      <link>https://example.substack.com/p/first-post</link>
      <guid isPermaLink="false">https://example.substack.com/p/first-post</guid>
      <pubDate>Fri, 04 Dec 2026 10:00:00 GMT</pubDate>
      <dc:creator>Example Author</dc:creator>
      <description><![CDATA[<p>Hello <strong>world</strong>.</p>]]></description>
      <content:encoded><![CDATA[<p>Hello <strong>world</strong>.</p><p>More content.</p>]]></content:encoded>
    </item>
    <item>
      <title>Second Post</title>
      <link>https://example.substack.com/p/second-post</link>
      <guid>post-2</guid>
      <pubDate>Thu, 03 Dec 2026 10:00:00 GMT</pubDate>
      <dc:creator>Guest</dc:creator>
      <description>Plain description</description>
    </item>
  </channel>
</rss>`;

describe("substack config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      substackConfig.safeParse({ resource: "publication", operation: "getMany" }).success,
      false,
    );
    assert.equal(
      substackConfig.safeParse({
        resource: "post",
        operation: "getMany",
        publicationUrl: "https://example.substack.com",
      }).success,
      true,
    );
  });

  it("accepts the default publication URL shape but runtime requires a value", () => {
    const parsed = substackConfig.safeParse({ resource: "publication", operation: "get" });
    assert.equal(parsed.success, true);
    assert.equal(parsed.data?.publicationUrl, "");
  });

  it("exports the node with no credential types", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["substack.api"],
    );
    assert.deepEqual(credentialTypes, []);
  });

  it("parses the node default config", () => {
    const definition = def("substack.api");
    assert.doesNotThrow(() => definition.config.parse(definition.defaultConfig));
  });
});

describe("substack url handling", () => {
  it("normalizes publication URLs", () => {
    assert.equal(
      parsePublicationUrl("https://example.substack.com/"),
      "https://example.substack.com",
    );
    assert.equal(parsePublicationUrl("example.substack.com"), "https://example.substack.com");
    assert.equal(parsePublicationUrl("https://blog.example.com"), "https://blog.example.com");
  });

  it("builds the feed URL", () => {
    assert.equal(feedUrl("https://example.substack.com"), "https://example.substack.com/feed");
    assert.equal(feedUrl("https://example.substack.com/feed"), "https://example.substack.com/feed");
  });

  it("rejects invalid URLs", () => {
    assert.throws(() => parsePublicationUrl(""), /required/);
    assert.throws(() => parsePublicationUrl("ftp://example.substack.com"), /http:\/\//);
  });
});

describe("substack feed parsing", () => {
  it("parses publication metadata and posts", () => {
    const feed = parseSubstackFeed(FEED_XML, "https://example.substack.com/feed");
    assert.deepEqual(feed.publication, {
      title: "Example Publication",
      description: "Thoughts on building things.",
      link: "https://example.substack.com",
      author: "Example Author",
      image: "https://example.substack.com/image.png",
      feedUrl: "https://example.substack.com/feed",
    });
    assert.equal(feed.posts.length, 2);
    assert.deepEqual(feed.posts[0], {
      title: "First Post",
      link: "https://example.substack.com/p/first-post",
      guid: "https://example.substack.com/p/first-post",
      pubDate: "Fri, 04 Dec 2026 10:00:00 GMT",
      author: "Example Author",
      description: "<p>Hello <strong>world</strong>.</p>",
      contentSnippet: "Hello world . More content.",
    });
    assert.equal(feed.posts[1]?.contentSnippet, "Plain description");
  });

  it("fails on invalid XML or missing channel", () => {
    assert.throws(
      () => parseSubstackFeed("<not-xml", "https://example.substack.com/feed"),
      /not valid XML/,
    );
    assert.throws(
      () => parseSubstackFeed("<rss></rss>", "https://example.substack.com/feed"),
      /missing an RSS channel/,
    );
  });
});

describe("substack node run", () => {
  it("gets publication metadata", async () => {
    const calls = mockFetch([{ text: FEED_XML }]);
    const result = await run({
      resource: "publication",
      operation: "get",
      publicationUrl: "https://example.substack.com",
    });

    assert.equal(result.port, "out");
    assert.equal(urlOf(calls[0]).toString(), "https://example.substack.com/feed");
    assert.equal(headersOf(calls[0])["user-agent"], "zerodot");
    assert.deepEqual(result.data, {
      title: "Example Publication",
      description: "Thoughts on building things.",
      link: "https://example.substack.com",
      author: "Example Author",
      image: "https://example.substack.com/image.png",
      feedUrl: "https://example.substack.com/feed",
    });
  });

  it("lists recent posts with limit", async () => {
    mockFetch([{ text: FEED_XML }]);
    const result = await run({
      resource: "post",
      operation: "getMany",
      publicationUrl: "example.substack.com",
      limit: 1,
    });

    assert.equal(result.port, "out");
    const data = result.data as { posts: unknown[]; feedUrl: string };
    assert.equal(data.posts.length, 1);
    assert.equal(data.feedUrl, "https://example.substack.com/feed");
  });

  it("reports feed errors with hints", async () => {
    mockFetch([{ status: 404, text: "Not found" }]);
    await assert.rejects(
      run({
        resource: "publication",
        operation: "get",
        publicationUrl: "https://example.substack.com",
      }),
      /Substack feed request failed \(404\).*Check the publication URL/,
    );
  });

  it("requires a publication URL at runtime", async () => {
    await assert.rejects(
      run({ resource: "publication", operation: "get", publicationUrl: "  " }),
      /"publicationUrl" is required/,
    );
  });
});
