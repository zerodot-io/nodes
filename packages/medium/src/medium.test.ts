// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callMedium, MEDIUM_CREDENTIAL, mediumAccess, mediumErrorOf } from "./api";
import { mediumConfig } from "./config";
import { mediumCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { accessToken: "medium-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: MEDIUM_CREDENTIAL, data: { accessToken: "medium-secret-token" } };

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; text?: string };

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
  const definition = def("medium.api");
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

describe("medium config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(mediumConfig.safeParse({ resource: "user", operation: "create" }).success, false);
    assert.equal(mediumConfig.safeParse({ resource: "user", operation: "getMe" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["medium.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["medium.accessToken"],
    );
  });

  it("requires userId for listing publications", () => {
    assert.equal(
      mediumConfig.safeParse({ resource: "publication", operation: "list" }).success,
      false,
    );
  });

  it("requires publicationId for contributors", () => {
    assert.equal(
      mediumConfig.safeParse({ resource: "publication", operation: "getContributors" }).success,
      false,
    );
  });

  it("requires title, content, and user or publication for post create", () => {
    assert.equal(
      mediumConfig.safeParse({
        resource: "post",
        operation: "create",
        userId: "u1",
        title: "Hello",
      }).success,
      false,
    );
    assert.equal(
      mediumConfig.safeParse({
        resource: "post",
        operation: "create",
        title: "Hello",
        content: "Body",
      }).success,
      false,
    );
    assert.equal(
      mediumConfig.safeParse({
        resource: "post",
        operation: "create",
        userId: "u1",
        title: "Hello",
        content: "Body",
      }).success,
      true,
    );
    assert.equal(
      mediumConfig.safeParse({
        resource: "post",
        operation: "create",
        publicationId: "p1",
        title: "Hello",
        content: "Body",
      }).success,
      true,
    );
  });
});

describe("medium credential", () => {
  it("needs the right type and a token", () => {
    assert.throws(() => mediumAccess(null), /needs a Medium integration token credential/);
    assert.throws(
      () => mediumAccess({ type: MEDIUM_CREDENTIAL, data: { accessToken: " " } }),
      /no "accessToken"/,
    );
  });

  it("tests the token with the me endpoint", async () => {
    const calls = mockFetch([{ body: { data: { id: "u1" } } }]);
    await mediumCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v1/me");
    assert.equal(headersOf(calls[0]).authorization, "Bearer medium-secret-token");
  });

  it("fails the test with the Medium message", async () => {
    mockFetch([{ status: 401, body: { errors: [{ message: "Token was invalid" }] } }]);
    await assert.rejects(
      Promise.resolve(mediumCredential.test?.(credential as never)),
      /Token was invalid.*did not accept the integration token/,
    );
  });
});

describe("medium requests", () => {
  it("gets the authenticated user", () => {
    const request = buildRequest(mediumConfig.parse({ resource: "user", operation: "getMe" }));
    assert.deepEqual(request, { method: "GET", path: "/v1/me" });
  });

  it("lists publications for a user", () => {
    const request = buildRequest(
      mediumConfig.parse({ resource: "publication", operation: "list", userId: "u1" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/v1/users/u1/publications" });
  });

  it("gets publication contributors", () => {
    const request = buildRequest(
      mediumConfig.parse({
        resource: "publication",
        operation: "getContributors",
        publicationId: "p1",
      }),
    );
    assert.deepEqual(request, { method: "GET", path: "/v1/publications/p1/contributors" });
  });

  it("creates a post for a user", () => {
    const request = buildRequest(
      mediumConfig.parse({
        resource: "post",
        operation: "create",
        userId: "u1",
        title: "Hello",
        contentFormat: "markdown",
        content: "# Hello",
        tags: "dev, writing, , test",
        canonicalUrl: "https://example.com/hello",
        publishStatus: "draft",
        license: "cc-40-by",
        notifyFollowers: true,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/v1/users/u1/posts",
      body: {
        title: "Hello",
        contentFormat: "markdown",
        content: "# Hello",
        publishStatus: "draft",
        license: "cc-40-by",
        notifyFollowers: true,
        tags: ["dev", "writing", "test"],
        canonicalUrl: "https://example.com/hello",
      },
    });
  });

  it("sends only the first three tags", () => {
    const request = buildRequest(
      mediumConfig.parse({
        resource: "post",
        operation: "create",
        userId: "u1",
        title: "Hello",
        content: "# Hello",
        tags: "one, two, three, four, five",
      }),
    );
    assert.deepEqual(request.body?.tags, ["one", "two", "three"]);
  });

  it("creates a post under a publication", () => {
    const request = buildRequest(
      mediumConfig.parse({
        resource: "post",
        operation: "create",
        userId: "u1",
        publicationId: "p1",
        title: "Hello",
        content: "<p>Hello</p>",
        contentFormat: "html",
      }),
    );
    assert.equal(request.method, "POST");
    assert.equal(request.path, "/v1/publications/p1/posts");
    assert.equal(request.body?.title, "Hello");
  });

  it("encodes path params", () => {
    const request = buildRequest(
      mediumConfig.parse({ resource: "publication", operation: "list", userId: "a/b" }),
    );
    assert.equal(request.path, "/v1/users/a%2Fb/publications");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(mediumConfig.parse({ resource: "publication", operation: "list" })),
      /needs a user ID|userId/i,
    );
    assert.throws(
      () =>
        buildRequest(
          mediumConfig.parse({
            resource: "post",
            operation: "create",
            title: "Hello",
            content: "Body",
          }),
        ),
      /needs a user ID|userId/i,
    );
  });
});

describe("medium network calls", () => {
  it("sends auth header and JSON body", async () => {
    const calls = mockFetch([{ body: { data: { id: "post1" } } }]);
    const result = await run({
      resource: "post",
      operation: "create",
      userId: "u1",
      title: "Hello",
      content: "Body",
      contentFormat: "markdown",
    });

    assert.equal(calls[0]?.url, "https://api.medium.com/v1/users/u1/posts");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer medium-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(bodyOf(calls[0]), {
      title: "Hello",
      contentFormat: "markdown",
      content: "Body",
      publishStatus: "public",
      license: "all-rights-reserved",
      notifyFollowers: false,
    });
    assert.deepEqual(result, { port: "out", data: { data: { id: "post1" } } });
  });

  it("runs get me, list publications, and get contributors", async () => {
    const calls = mockFetch([
      { body: { data: { id: "u1", username: "me" } } },
      { body: { data: [{ id: "p1" }] } },
      { body: { data: [{ userId: "u2", role: "editor" }] } },
    ]);

    assert.deepEqual(await run({ resource: "user", operation: "getMe" }), {
      port: "out",
      data: { data: { id: "u1", username: "me" } },
    });
    assert.deepEqual(await run({ resource: "publication", operation: "list", userId: "u1" }), {
      port: "out",
      data: { data: [{ id: "p1" }] },
    });
    assert.deepEqual(
      await run({ resource: "publication", operation: "getContributors", publicationId: "p1" }),
      { port: "out", data: { data: [{ userId: "u2", role: "editor" }] } },
    );

    assert.equal(urlOf(calls[0]).pathname, "/v1/me");
    assert.equal(urlOf(calls[1]).pathname, "/v1/users/u1/publications");
    assert.equal(urlOf(calls[2]).pathname, "/v1/publications/p1/contributors");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "user", operation: "getMe" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Medium error shapes and status hints", async () => {
    mockFetch([{ status: 401, body: { errors: [{ message: "Token was invalid" }] } }]);
    await assert.rejects(
      run({ resource: "user", operation: "getMe" }),
      /Token was invalid.*did not accept the integration token/,
    );

    mockFetch([{ status: 403, body: { errors: [{ message: "Forbidden" }] } }]);
    await assert.rejects(
      run({ resource: "user", operation: "getMe" }),
      /Forbidden.*denied this action/,
    );

    mockFetch([{ status: 429, body: { errors: [{ message: "Rate limit" }] } }]);
    await assert.rejects(run({ resource: "user", operation: "getMe" }), /rate limit reached/i);
  });

  it("never leaks the token in errors", async () => {
    mockFetch([{ status: 401, body: { errors: [{ message: "Unauthorized" }] } }]);
    await assert.rejects(
      callMedium(access, { method: "GET", path: "/v1/me" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /medium-secret-token/);
        assert.match(message, /did not accept the integration token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "user", operation: "getMe" }, null),
      /needs a Medium integration token credential/,
    );
  });
});

describe("medium error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = mediumErrorOf("GET /v1/me", 403, { errors: [{ message: "Forbidden" }] });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /medium-secret-token/);
    assert.equal(error.status, 403);
  });
});
