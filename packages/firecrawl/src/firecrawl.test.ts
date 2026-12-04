// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  callFirecrawl,
  callFirecrawlUrl,
  FIRECRAWL_CREDENTIAL,
  firecrawlAccess,
  firecrawlErrorOf,
  pollCrawl,
  withAllCrawlData,
} from "./api";
import { firecrawlConfig } from "./config";
import { firecrawlCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { apiKey: "fc-secret-key", baseUrl: "https://api.firecrawl.dev" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: FIRECRAWL_CREDENTIAL,
  data: { apiKey: "fc-secret-key", baseUrl: "https://api.firecrawl.dev" },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; headers?: Record<string, string>; text?: string };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const body = answer.text ?? (answer.status === 204 ? "" : JSON.stringify(answer.body ?? {}));
    return new Response(answer.status === 204 ? null : body, {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("firecrawl.api");
  return await definition.run({
    config: definition.config.parse(config),
    input: null,
    credential: cred,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

afterEach(() => mock.restoreAll());

describe("firecrawl config", () => {
  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["firecrawl.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["firecrawl.api"],
    );
  });

  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      firecrawlConfig.safeParse({ resource: "scrape", operation: "create" }).success,
      false,
    );
    assert.equal(
      firecrawlConfig.safeParse({ resource: "crawl", operation: "getStatus", crawlId: "c1" })
        .success,
      true,
    );
  });
});

describe("firecrawl credential", () => {
  it("needs the right type and an API key", () => {
    assert.throws(() => firecrawlAccess(null), /needs a Firecrawl API credential/);
    assert.throws(
      () => firecrawlAccess({ type: FIRECRAWL_CREDENTIAL, data: { apiKey: " " } }),
      /no "apiKey"/,
    );
  });

  it("uses the default base URL when missing", () => {
    const resolved = firecrawlAccess({
      type: FIRECRAWL_CREDENTIAL,
      data: { apiKey: "fc-key" },
    });
    assert.equal(resolved.baseUrl, "https://api.firecrawl.dev");
  });

  it("tests the key with queue status", async () => {
    const calls = mockFetch([{ body: { success: true } }]);
    await firecrawlCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v2/team/queue-status");
    assert.equal(headersOf(calls[0]).authorization, "Bearer fc-secret-key");
  });

  it("fails the test with the Firecrawl message", async () => {
    mockFetch([{ status: 401, body: { success: false, error: "Unauthorized" } }]);
    await assert.rejects(
      Promise.resolve(firecrawlCredential.test?.(credential as never)),
      /Unauthorized.*did not accept the API key/,
    );
  });
});

describe("firecrawl requests", () => {
  it("builds a scrape request", () => {
    const request = buildRequest(
      firecrawlConfig.parse({
        resource: "scrape",
        operation: "scrapeUrl",
        url: "https://example.com",
        formats: ["markdown", "html"],
        onlyMainContent: true,
        waitFor: 1000,
        timeout: 30000,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/v2/scrape",
      body: {
        url: "https://example.com",
        formats: [{ type: "markdown" }, { type: "html" }],
        onlyMainContent: true,
        waitFor: 1000,
        timeout: 30000,
      },
    });
  });

  it("builds a crawl create request", () => {
    const request = buildRequest(
      firecrawlConfig.parse({
        resource: "crawl",
        operation: "create",
        url: "https://example.com",
        limit: 10,
        maxDiscoveryDepth: 2,
        sitemap: "include",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/v2/crawl",
      body: {
        url: "https://example.com",
        limit: 10,
        maxDiscoveryDepth: 2,
        sitemap: "include",
      },
    });
  });

  it("builds a crawl get status request", () => {
    const request = buildRequest(
      firecrawlConfig.parse({
        resource: "crawl",
        operation: "getStatus",
        crawlId: "crawl-123",
      }),
    );
    assert.deepEqual(request, { method: "GET", path: "/v2/crawl/crawl-123" });
  });

  it("builds a map request", () => {
    const request = buildRequest(
      firecrawlConfig.parse({
        resource: "map",
        operation: "mapUrls",
        url: "https://example.com",
        search: "docs",
        sitemap: "include",
        includeSubdomains: true,
        ignoreQueryParameters: true,
        limit: 50,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/v2/map",
      body: {
        url: "https://example.com",
        search: "docs",
        sitemap: "include",
        includeSubdomains: true,
        ignoreQueryParameters: true,
        limit: 50,
      },
    });
  });

  it("builds a search request", () => {
    const request = buildRequest(
      firecrawlConfig.parse({
        resource: "search",
        operation: "search",
        query: "firecrawl",
        limit: 5,
        sources: ["web", "news"],
        country: "us",
        timeout: 15000,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/v2/search",
      body: {
        query: "firecrawl",
        limit: 5,
        sources: ["web", "news"],
        country: "us",
        timeout: 15000,
      },
    });
  });

  it("encodes crawl IDs in the path", () => {
    const request = buildRequest(
      firecrawlConfig.parse({
        resource: "crawl",
        operation: "getStatus",
        crawlId: "id/with space",
      }),
    );
    assert.equal(request.path, "/v2/crawl/id%2Fwith%20space");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => firecrawlConfig.parse({ resource: "scrape", operation: "scrapeUrl" }),
      /url/i,
    );
    assert.throws(
      () => firecrawlConfig.parse({ resource: "crawl", operation: "getStatus" }),
      /crawlId/i,
    );
    assert.throws(
      () => firecrawlConfig.parse({ resource: "search", operation: "search" }),
      /query/i,
    );
  });
});

describe("firecrawl network calls", () => {
  it("sends bearer auth and JSON body", async () => {
    const calls = mockFetch([{ body: { success: true, data: { markdown: "# Hello" } } }]);
    const result = await run({
      resource: "scrape",
      operation: "scrapeUrl",
      url: "https://example.com",
    });

    assert.equal(calls[0]?.url, "https://api.firecrawl.dev/v2/scrape");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer fc-secret-key");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(bodyOf(calls[0]), {
      url: "https://example.com",
      formats: [{ type: "markdown" }],
      onlyMainContent: true,
    });
    assert.deepEqual(result, {
      port: "out",
      data: { success: true, data: { markdown: "# Hello" } },
    });
  });

  it("retries 429 responses with Retry-After", async () => {
    const calls = mockFetch([
      {
        status: 429,
        headers: { "retry-after": "0" },
        body: { success: false, error: "Rate limit" },
      },
      { body: { success: true, data: { markdown: "ok" } } },
    ]);

    const result = await callFirecrawl(
      access,
      { method: "POST", path: "/v2/scrape", body: { url: "https://example.com" } },
      options,
    );

    assert.equal(calls.length, 2);
    assert.deepEqual(result, { success: true, data: { markdown: "ok" } });
  });

  it("follows next pages for crawl get status", async () => {
    const calls = mockFetch([
      {
        body: {
          success: true,
          status: "completed",
          next: "https://api.firecrawl.dev/v2/crawl/c1?skip=1",
          data: [{ markdown: "page1" }],
        },
      },
      {
        body: {
          success: true,
          status: "completed",
          next: null,
          data: [{ markdown: "page2" }],
        },
      },
    ]);

    const result = await run({
      resource: "crawl",
      operation: "getStatus",
      crawlId: "c1",
    });

    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[1]).pathname, "/v2/crawl/c1");
    assert.equal(urlOf(calls[1]).searchParams.get("skip"), "1");
    assert.deepEqual(result, {
      port: "out",
      data: {
        success: true,
        status: "completed",
        next: null,
        data: [{ markdown: "page1" }, { markdown: "page2" }],
      },
    });
  });

  it("polls crawl create until done and follows next", async () => {
    const calls = mockFetch([
      { body: { success: true, id: "crawl-1", url: "https://api.firecrawl.dev/v2/crawl/crawl-1" } },
      { body: { success: true, status: "scraping", data: [] } },
      {
        body: {
          success: true,
          status: "completed",
          next: "https://api.firecrawl.dev/v2/crawl/crawl-1?skip=1",
          data: [{ markdown: "a" }],
        },
      },
      { body: { success: true, status: "completed", next: null, data: [{ markdown: "b" }] } },
    ]);

    const result = await run({
      resource: "crawl",
      operation: "create",
      url: "https://example.com",
      pollUntilDone: true,
      pollIntervalMs: 250,
    });

    assert.equal(calls.length, 4);
    assert.equal(urlOf(calls[0]).pathname, "/v2/crawl");
    assert.equal(urlOf(calls[1]).pathname, "/v2/crawl/crawl-1");
    assert.equal(urlOf(calls[2]).pathname, "/v2/crawl/crawl-1");
    assert.equal(urlOf(calls[3]).searchParams.get("skip"), "1");
    assert.deepEqual(result, {
      port: "out",
      data: {
        success: true,
        status: "completed",
        next: null,
        data: [{ markdown: "a" }, { markdown: "b" }],
      },
    });
  });

  it("maps map and search operations", async () => {
    const calls = mockFetch([
      { body: { success: true, links: [{ url: "https://example.com" }] } },
      { body: { success: true, data: { web: [{ url: "https://example.com" }] } } },
    ]);

    assert.deepEqual(
      await run({ resource: "map", operation: "mapUrls", url: "https://example.com" }),
      { port: "out", data: { success: true, links: [{ url: "https://example.com" }] } },
    );
    assert.deepEqual(await run({ resource: "search", operation: "search", query: "hello" }), {
      port: "out",
      data: { success: true, data: { web: [{ url: "https://example.com" }] } },
    });

    assert.equal(urlOf(calls[0]).pathname, "/v2/map");
    assert.equal(urlOf(calls[1]).pathname, "/v2/search");
    assert.deepEqual(bodyOf(calls[1]), { query: "hello", sources: ["web"] });
  });

  it("maps Firecrawl error shapes and status hints", async () => {
    mockFetch([{ status: 401, body: { success: false, error: "Bad key", code: "AUTH" } }]);
    await assert.rejects(
      run({ resource: "scrape", operation: "scrapeUrl", url: "https://example.com" }),
      /Bad key.*did not accept the API key.*Error code AUTH/,
    );

    mockFetch(
      Array.from({ length: 5 }, () => ({
        status: 429,
        body: { success: false, error: "Rate limit" },
      })),
    );
    await assert.rejects(
      callFirecrawl(
        access,
        { method: "POST", path: "/v2/scrape", body: { url: "https://example.com" } },
        { ...options, sleep: async () => {} },
      ),
      /Rate limit.*rate limit reached/i,
    );
  });

  it("never leaks the API key in errors", async () => {
    mockFetch([{ status: 401, body: { success: false, error: "Unauthorized" } }]);
    await assert.rejects(
      callFirecrawl(access, { method: "GET", path: "/v2/team/queue-status" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /fc-secret-key/);
        assert.match(message, /did not accept the API key/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "scrape", operation: "scrapeUrl", url: "https://example.com" }, null),
      /needs a Firecrawl API credential/,
    );
  });
});

describe("firecrawl helpers", () => {
  it("does not repeat the base URL sub-path on a next page URL", async () => {
    const proxied = { apiKey: "k", baseUrl: "https://example.com/firecrawl" };
    const calls = mockFetch([{ body: { data: [] } }, { body: { data: [] } }]);
    await callFirecrawlUrl(proxied, "https://example.com/firecrawl/v2/crawl/c1?skip=1", options);
    await callFirecrawlUrl(proxied, "https://example.com/v2/crawl/c1?skip=2", options);
    assert.deepEqual(
      calls.map((call) => call.url),
      [
        "https://example.com/firecrawl/v2/crawl/c1?skip=1",
        "https://example.com/firecrawl/v2/crawl/c1?skip=2",
      ],
    );
  });

  it("formats errors without leaking secrets", () => {
    const error = firecrawlErrorOf("GET /v2/team/queue-status", 403, {
      success: false,
      error: "Forbidden",
      code: "FORBIDDEN",
      jobId: "job-1",
    });
    assert.match(error.message, /Forbidden/);
    assert.match(error.message, /Error code FORBIDDEN/);
    assert.match(error.message, /Job ID job-1/);
    assert.doesNotMatch(error.message, /fc-secret-key/);
    assert.equal(error.status, 403);
  });

  it("follows next crawl data pages", async () => {
    mockFetch([
      {
        body: {
          success: true,
          status: "completed",
          next: "https://api.firecrawl.dev/v2/crawl/c1?n=2",
          data: [{ id: 2 }],
        },
      },
    ]);
    const result = await withAllCrawlData(
      access,
      {
        success: true,
        status: "completed",
        next: "https://api.firecrawl.dev/v2/crawl/c1?n=1",
        data: [{ id: 1 }],
      },
      options,
    );
    assert.deepEqual(result.data, [{ id: 1 }, { id: 2 }]);
    assert.equal(result.next, null);
  });

  it("caps crawl polling iterations", async () => {
    mockFetch(Array.from({ length: 3 }, () => ({ body: { success: true, status: "scraping" } })));
    await assert.rejects(
      pollCrawl(access, "crawl-1", { ...options, maxPollIterations: 3, pollIntervalMs: 1 }),
      /did not finish after 3 polls/,
    );
  });
});
