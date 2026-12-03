// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callYourls, YOURLS_CREDENTIAL, yourlsAccess, yourlsErrorOf } from "./api";
import { yourlsConfig } from "./config";
import { yourlsCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "https://sho.rt", signature: "secret-signature" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: YOURLS_CREDENTIAL,
  data: { baseUrl: "https://sho.rt", signature: "secret-signature" },
};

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

const bodyOf = (call: Call | undefined): URLSearchParams =>
  new URLSearchParams(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("yourls.api");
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

describe("yourls config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(yourlsConfig.safeParse({ resource: "db", operation: "shorten" }).success, false);
    assert.equal(yourlsConfig.safeParse({ resource: "url", operation: "shorten" }).success, true);
    assert.equal(yourlsConfig.safeParse({ resource: "db", operation: "stats" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["yourls.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["yourls.api"],
    );
  });
});

describe("yourls credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => yourlsAccess(null), /needs a YOURLS API credential/);
    assert.throws(
      () => yourlsAccess({ type: YOURLS_CREDENTIAL, data: { baseUrl: "", signature: "sig" } }),
      /no "baseUrl"/,
    );
    assert.throws(
      () =>
        yourlsAccess({
          type: YOURLS_CREDENTIAL,
          data: { baseUrl: "https://sho.rt", signature: " " },
        }),
      /no "signature"/,
    );
    assert.throws(
      () =>
        yourlsAccess({
          type: YOURLS_CREDENTIAL,
          data: { baseUrl: "not-a-url", signature: "sig" },
        }),
      /not a valid address/,
    );
  });

  it("normalizes the base URL", () => {
    const result = yourlsAccess({
      type: YOURLS_CREDENTIAL,
      data: { baseUrl: "https://sho.rt/", signature: "sig" },
    });
    assert.equal(result.baseUrl, "https://sho.rt");
  });

  it("tests the credential with db-stats", async () => {
    const calls = mockFetch([{ body: { statusCode: 200, db_stats: { total_links: 1 } } }]);
    await yourlsCredential.test?.(credential as never);
    assert.equal(calls[0]?.url, "https://sho.rt/yourls-api.php");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(bodyOf(calls[0]).get("action"), "db-stats");
    assert.equal(bodyOf(calls[0]).get("signature"), "secret-signature");
    assert.equal(bodyOf(calls[0]).get("format"), "json");
  });

  it("fails the test with the YOURLS message", async () => {
    mockFetch([{ status: 403, body: { status: "fail", message: "Invalid signature" } }]);
    await assert.rejects(
      Promise.resolve(yourlsCredential.test?.(credential as never)),
      /Invalid signature.*did not accept the signature|Invalid signature/,
    );
  });
});

describe("yourls requests", () => {
  it("shortens a URL", () => {
    const request = buildRequest(
      yourlsConfig.parse({
        resource: "url",
        operation: "shorten",
        url: "https://example.com/long",
        keyword: "ex",
        title: "Example",
      }),
    );
    assert.deepEqual(request, {
      action: "shorturl",
      params: { url: "https://example.com/long", keyword: "ex", title: "Example" },
    });
  });

  it("expands a URL", () => {
    const request = buildRequest(
      yourlsConfig.parse({ resource: "url", operation: "expand", shorturl: "ex" }),
    );
    assert.deepEqual(request, { action: "expand", params: { shorturl: "ex" } });
  });

  it("gets URL stats", () => {
    const request = buildRequest(
      yourlsConfig.parse({ resource: "url", operation: "stats", shorturl: "ex" }),
    );
    assert.deepEqual(request, { action: "url-stats", params: { shorturl: "ex" } });
  });

  it("gets database stats", () => {
    const request = buildRequest(yourlsConfig.parse({ resource: "db", operation: "stats" }));
    assert.deepEqual(request, { action: "db-stats" });
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(yourlsConfig.parse({ resource: "url", operation: "shorten" })),
      /needs "url"/,
    );
    assert.throws(
      () => buildRequest(yourlsConfig.parse({ resource: "url", operation: "expand" })),
      /needs "shorturl"/,
    );
    assert.throws(
      () => buildRequest(yourlsConfig.parse({ resource: "url", operation: "stats" })),
      /needs "shorturl"/,
    );
  });
});

describe("yourls network calls", () => {
  it("sends form-encoded POST with signature and format", async () => {
    const calls = mockFetch([
      {
        body: {
          statusCode: 200,
          shorturl: "https://sho.rt/ex",
          url: { keyword: "ex", url: "https://example.com/long" },
        },
      },
    ]);
    const result = await run({
      resource: "url",
      operation: "shorten",
      url: "https://example.com/long",
      keyword: "ex",
    });

    assert.equal(calls[0]?.url, "https://sho.rt/yourls-api.php");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0])["content-type"], "application/x-www-form-urlencoded");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    const body = bodyOf(calls[0]);
    assert.equal(body.get("signature"), "secret-signature");
    assert.equal(body.get("format"), "json");
    assert.equal(body.get("action"), "shorturl");
    assert.equal(body.get("url"), "https://example.com/long");
    assert.equal(body.get("keyword"), "ex");
    assert.deepEqual(result, {
      port: "out",
      data: {
        statusCode: 200,
        shorturl: "https://sho.rt/ex",
        url: { keyword: "ex", url: "https://example.com/long" },
      },
    });
  });

  it("runs expand, url stats, and db stats operations", async () => {
    const calls = mockFetch([
      { body: { statusCode: 200, longurl: "https://example.com/long", keyword: "ex" } },
      { body: { statusCode: 200, link: { clicks: "5" } } },
      { body: { statusCode: 200, db_stats: { total_links: "10", total_clicks: "20" } } },
    ]);

    assert.deepEqual(await run({ resource: "url", operation: "expand", shorturl: "ex" }), {
      port: "out",
      data: { statusCode: 200, longurl: "https://example.com/long", keyword: "ex" },
    });
    assert.deepEqual(await run({ resource: "url", operation: "stats", shorturl: "ex" }), {
      port: "out",
      data: { statusCode: 200, link: { clicks: "5" } },
    });
    assert.deepEqual(await run({ resource: "db", operation: "stats" }), {
      port: "out",
      data: { statusCode: 200, db_stats: { total_links: "10", total_clicks: "20" } },
    });

    assert.equal(bodyOf(calls[0]).get("action"), "expand");
    assert.equal(bodyOf(calls[0]).get("shorturl"), "ex");
    assert.equal(bodyOf(calls[1]).get("action"), "url-stats");
    assert.equal(bodyOf(calls[2]).get("action"), "db-stats");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "db", operation: "stats" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps HTTP errors", async () => {
    mockFetch([{ status: 403, body: { message: "Invalid signature" } }]);
    await assert.rejects(
      run({ resource: "db", operation: "stats" }),
      /Invalid signature.*did not accept the signature|Invalid signature/,
    );
  });

  it("maps body-level failures", async () => {
    mockFetch([
      {
        status: 200,
        body: { status: "fail", code: "error:nourl", message: "Missing URL", statusCode: 400 },
      },
    ]);
    await assert.rejects(run({ resource: "url", operation: "shorten", url: "https://x.com" }), /Missing URL/);
  });

  it("never leaks the signature in errors", async () => {
    mockFetch([{ status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(
      callYourls(access, { action: "db-stats" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /secret-signature/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "db", operation: "stats" }, null),
      /needs a YOURLS API credential/,
    );
  });
});

describe("yourls error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = yourlsErrorOf("db-stats", 403, { message: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /secret-signature/);
    assert.equal(error.status, 403);
  });
});
