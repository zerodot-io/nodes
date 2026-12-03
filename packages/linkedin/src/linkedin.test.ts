// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callLinkedIn, LINKEDIN_CREDENTIAL, linkedinAccess, linkedinErrorOf } from "./api";
import { linkedinConfig } from "./config";
import { linkedinCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { accessToken: "li-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: LINKEDIN_CREDENTIAL, data: { accessToken: "li-secret-token" } };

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

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("linkedin.api");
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

describe("linkedin config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(linkedinConfig.safeParse({ resource: "post", operation: "getMe" }).success, false);
    assert.equal(linkedinConfig.safeParse({ resource: "user", operation: "getMe" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["linkedin.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["linkedin.accessToken"],
    );
  });
});

describe("linkedin credential", () => {
  it("needs the right type and a token", () => {
    assert.throws(() => linkedinAccess(null), /needs a LinkedIn access token credential/);
    assert.throws(
      () => linkedinAccess({ type: LINKEDIN_CREDENTIAL, data: { accessToken: " " } }),
      /no "accessToken"/,
    );
  });

  it("tests the token with the userinfo endpoint", async () => {
    const calls = mockFetch([{ body: { sub: "abc123", name: "Ada Lovelace" } }]);
    await linkedinCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v2/userinfo");
    assert.equal(headersOf(calls[0]).authorization, "Bearer li-secret-token");
  });

  it("fails the test with the LinkedIn message", async () => {
    mockFetch([{ status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(
      Promise.resolve(linkedinCredential.test?.(credential as never)),
      /Unauthorized.*did not accept the access token/,
    );
  });
});

describe("linkedin requests", () => {
  it("creates a post", () => {
    const request = buildRequest(
      linkedinConfig.parse({
        resource: "post",
        operation: "create",
        author: "urn:li:person:abc123",
        text: "Hello LinkedIn",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/v2/ugcPosts",
      body: {
        author: "urn:li:person:abc123",
        lifecycleState: "PUBLISHED",
        specificContent: {
          "com.linkedin.ugc.ShareContent": {
            shareCommentary: { text: "Hello LinkedIn" },
            shareMediaCategory: "NONE",
          },
        },
        visibility: {
          "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC",
        },
      },
    });
  });

  it("deletes a post", () => {
    const request = buildRequest(
      linkedinConfig.parse({
        resource: "post",
        operation: "delete",
        postUrn: "urn:li:ugcPost:123",
      }),
    );
    assert.deepEqual(request, {
      method: "DELETE",
      path: "/v2/ugcPosts/urn%3Ali%3AugcPost%3A123",
    });
  });

  it("gets the current user", () => {
    const request = buildRequest(linkedinConfig.parse({ resource: "user", operation: "getMe" }));
    assert.deepEqual(request, { method: "GET", path: "/v2/userinfo" });
  });

  it("encodes post URNs in the path", () => {
    const request = buildRequest(
      linkedinConfig.parse({
        resource: "post",
        operation: "delete",
        postUrn: "urn:li:share:1/2",
      }),
    );
    assert.equal(request.path, "/v2/ugcPosts/urn%3Ali%3Ashare%3A1%2F2");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () =>
        buildRequest(
          linkedinConfig.parse({
            resource: "post",
            operation: "create",
            author: "urn:li:person:1",
          }),
        ),
      /needs "text"/,
    );
    assert.throws(
      () =>
        buildRequest(linkedinConfig.parse({ resource: "post", operation: "create", text: "hi" })),
      /needs "author"/,
    );
    assert.throws(
      () => buildRequest(linkedinConfig.parse({ resource: "post", operation: "delete" })),
      /needs "postUrn"/,
    );
  });
});

describe("linkedin network calls", () => {
  it("sends bearer auth and JSON body", async () => {
    const calls = mockFetch([{ body: { id: "urn:li:ugcPost:1" } }]);
    const result = await run({
      resource: "post",
      operation: "create",
      author: "urn:li:person:abc123",
      text: "Hello LinkedIn",
    });
    assert.equal(calls[0]?.url, "https://api.linkedin.com/v2/ugcPosts");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer li-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.equal(headersOf(calls[0])["x-restli-protocol-version"], "2.0.0");
    assert.equal(headersOf(calls[0])["linkedin-version"], "202601");
    assert.deepEqual(bodyOf(calls[0]), {
      author: "urn:li:person:abc123",
      lifecycleState: "PUBLISHED",
      specificContent: {
        "com.linkedin.ugc.ShareContent": {
          shareCommentary: { text: "Hello LinkedIn" },
          shareMediaCategory: "NONE",
        },
      },
      visibility: {
        "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC",
      },
    });
    assert.deepEqual(result, { port: "out", data: { id: "urn:li:ugcPost:1" } });
  });

  it("runs delete and get current user operations", async () => {
    const calls = mockFetch([{ status: 204 }, { body: { sub: "abc123", name: "Ada Lovelace" } }]);

    assert.deepEqual(
      await run({ resource: "post", operation: "delete", postUrn: "urn:li:ugcPost:123" }),
      { port: "out", data: { success: true } },
    );
    assert.deepEqual(await run({ resource: "user", operation: "getMe" }), {
      port: "out",
      data: { sub: "abc123", name: "Ada Lovelace" },
    });

    assert.equal(calls[0]?.init.method, "DELETE");
    assert.equal(urlOf(calls[0]).pathname, "/v2/ugcPosts/urn%3Ali%3AugcPost%3A123");
    assert.equal(urlOf(calls[1]).pathname, "/v2/userinfo");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({
      resource: "post",
      operation: "delete",
      postUrn: "urn:li:ugcPost:123",
    });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps LinkedIn error shapes and status hints", async () => {
    mockFetch([{ status: 400, body: { message: "Bad request" } }]);
    await assert.rejects(
      run({ resource: "post", operation: "create", author: "urn:li:person:1", text: "hi" }),
      /Bad request/,
    );

    mockFetch([{ status: 403, body: { message: "Not enough permissions" } }]);
    await assert.rejects(
      run({ resource: "user", operation: "getMe" }),
      /Not enough permissions.*may lack the required scopes/,
    );

    mockFetch([{ status: 429, body: { message: "Too Many Requests" } }]);
    await assert.rejects(run({ resource: "user", operation: "getMe" }), /rate limit reached/i);
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([{ status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(
      callLinkedIn(access, { method: "GET", path: "/v2/userinfo" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /li-secret-token/);
        assert.match(message, /did not accept the access token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "user", operation: "getMe" }, null),
      /needs a LinkedIn access token credential/,
    );
  });
});

describe("linkedin error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = linkedinErrorOf("GET /v2/userinfo", 403, { message: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /li-secret-token/);
    assert.equal(error.status, 403);
  });
});
