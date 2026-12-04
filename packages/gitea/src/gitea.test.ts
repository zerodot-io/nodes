// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callGitea, GITEA_CREDENTIAL, giteaAccess, giteaErrorOf } from "./api";
import { giteaConfig } from "./config";
import { giteaCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "https://gitea.example.com/api/v1", accessToken: "gt-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: GITEA_CREDENTIAL,
  data: { baseUrl: "https://gitea.example.com/api/v1", accessToken: "gt-secret-token" },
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

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("gitea.api");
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

describe("gitea config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(giteaConfig.safeParse({ resource: "issue", operation: "delete" }).success, false);
    assert.equal(
      giteaConfig.safeParse({ resource: "repository", operation: "list" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["gitea.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["gitea.api"],
    );
  });
});

describe("gitea credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => giteaAccess(null), /needs a Gitea credential/);
    assert.equal(
      giteaAccess({
        type: GITEA_CREDENTIAL,
        data: { baseUrl: "https://gitea.example.com/api/v1/", accessToken: "x" },
      }).baseUrl,
      "https://gitea.example.com/api/v1",
    );
    assert.throws(
      () => giteaAccess({ type: GITEA_CREDENTIAL, data: { baseUrl: " ", accessToken: "x" } }),
      /no "baseUrl"/,
    );
    assert.throws(
      () =>
        giteaAccess({
          type: GITEA_CREDENTIAL,
          data: { baseUrl: "https://gitea.example.com/api/v1", accessToken: " " },
        }),
      /no "accessToken"/,
    );
  });

  it("tests the token with the current user endpoint", async () => {
    const calls = mockFetch([{ body: { id: 1, login: "alice" } }]);
    await giteaCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/v1/user");
    assert.equal(headersOf(calls[0]).authorization, "token gt-secret-token");
  });

  it("fails the test with the Gitea message", async () => {
    mockFetch([{ status: 401, body: { message: "token is required" } }]);
    await assert.rejects(
      Promise.resolve(giteaCredential.test?.(credential as never)),
      /token is required.*did not accept the access token/,
    );
  });
});

describe("gitea requests", () => {
  it("creates an issue", () => {
    const request = buildRequest(
      giteaConfig.parse({
        resource: "issue",
        operation: "create",
        owner: "octo",
        repo: "hello",
        title: "Bug report",
        body: "Something broke",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/repos/octo/hello/issues",
      body: { title: "Bug report", body: "Something broke" },
    });
  });

  it("gets an issue", () => {
    const request = buildRequest(
      giteaConfig.parse({
        resource: "issue",
        operation: "get",
        owner: "octo",
        repo: "hello",
        issueIndex: 7,
      }),
    );
    assert.deepEqual(request, { method: "GET", path: "/repos/octo/hello/issues/7" });
  });

  it("lists issues", () => {
    const request = buildRequest(
      giteaConfig.parse({
        resource: "issue",
        operation: "list",
        owner: "octo",
        repo: "hello",
        state: "closed",
        page: 2,
        limit: 20,
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/repos/octo/hello/issues",
      query: { state: "closed", type: "issues", page: 2, limit: 20 },
    });
  });

  it("creates a repository for the authenticated user", () => {
    const request = buildRequest(
      giteaConfig.parse({
        resource: "repository",
        operation: "create",
        repoName: "new-repo",
        description: "A repo",
        private: true,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/user/repos",
      body: { name: "new-repo", description: "A repo", private: true },
    });
  });

  it("creates a repository in an organization", () => {
    const request = buildRequest(
      giteaConfig.parse({
        resource: "repository",
        operation: "create",
        owner: "my-org",
        repoName: "new-repo",
        private: false,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/orgs/my-org/repos",
      body: { name: "new-repo", private: false },
    });
  });

  it("gets a repository", () => {
    const request = buildRequest(
      giteaConfig.parse({
        resource: "repository",
        operation: "get",
        owner: "octo",
        repo: "hello",
      }),
    );
    assert.deepEqual(request, { method: "GET", path: "/repos/octo/hello" });
  });

  it("lists repositories for authenticated user, user, and org", () => {
    assert.deepEqual(
      buildRequest(
        giteaConfig.parse({
          resource: "repository",
          operation: "list",
          repoScope: "authenticated",
          page: 1,
          limit: 10,
        }),
      ),
      { method: "GET", path: "/user/repos", query: { page: 1, limit: 10 } },
    );
    assert.deepEqual(
      buildRequest(
        giteaConfig.parse({
          resource: "repository",
          operation: "list",
          repoScope: "user",
          owner: "octo",
        }),
      ),
      { method: "GET", path: "/users/octo/repos", query: {} },
    );
    assert.deepEqual(
      buildRequest(
        giteaConfig.parse({
          resource: "repository",
          operation: "list",
          repoScope: "org",
          owner: "my-org",
        }),
      ),
      { method: "GET", path: "/orgs/my-org/repos", query: {} },
    );
  });

  it("encodes path params", () => {
    const request = buildRequest(
      giteaConfig.parse({
        resource: "issue",
        operation: "get",
        owner: "a/b",
        repo: "c d",
        issueIndex: 1,
      }),
    );
    assert.equal(request.path, "/repos/a%2Fb/c%20d/issues/1");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () =>
        buildRequest(
          giteaConfig.parse({ resource: "issue", operation: "create", owner: "o", repo: "r" }),
        ),
      /Issue create needs a title|needs "title"/,
    );
    assert.throws(
      () =>
        buildRequest(
          giteaConfig.parse({ resource: "issue", operation: "get", owner: "o", repo: "r" }),
        ),
      /needs an issue index|issueIndex/i,
    );
    assert.throws(
      () => buildRequest(giteaConfig.parse({ resource: "repository", operation: "create" })),
      /needs "repoName"|Repository create needs a repository name/,
    );
  });
});

describe("gitea network calls", () => {
  it("sends auth header and JSON body", async () => {
    const calls = mockFetch([{ body: { id: 1, number: 7, title: "Bug report" } }]);
    const result = await run({
      resource: "issue",
      operation: "create",
      owner: "octo",
      repo: "hello",
      title: "Bug report",
      body: "Something broke",
    });

    assert.equal(calls[0]?.url, "https://gitea.example.com/api/v1/repos/octo/hello/issues");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "token gt-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(bodyOf(calls[0]), { title: "Bug report", body: "Something broke" });
    assert.deepEqual(result, { port: "out", data: { id: 1, number: 7, title: "Bug report" } });
  });

  it("runs get and list issue operations", async () => {
    const calls = mockFetch([{ body: { id: 1, number: 7 } }, { body: [{ id: 1, number: 7 }] }]);

    assert.deepEqual(
      await run({
        resource: "issue",
        operation: "get",
        owner: "octo",
        repo: "hello",
        issueIndex: 7,
      }),
      { port: "out", data: { id: 1, number: 7 } },
    );
    assert.deepEqual(
      await run({
        resource: "issue",
        operation: "list",
        owner: "octo",
        repo: "hello",
        state: "open",
        page: 1,
        limit: 30,
      }),
      { port: "out", data: [{ id: 1, number: 7 }] },
    );

    assert.equal(urlOf(calls[0]).pathname, "/api/v1/repos/octo/hello/issues/7");
    assert.equal(urlOf(calls[1]).pathname, "/api/v1/repos/octo/hello/issues");
    assert.equal(urlOf(calls[1]).searchParams.get("state"), "open");
    assert.equal(urlOf(calls[1]).searchParams.get("type"), "issues");
    assert.equal(urlOf(calls[1]).searchParams.get("page"), "1");
    assert.equal(urlOf(calls[1]).searchParams.get("limit"), "30");
  });

  it("runs repository operations", async () => {
    const calls = mockFetch([
      { body: { id: 10, name: "new-repo" } },
      { body: { id: 11, name: "org-repo" } },
      { body: { id: 10, full_name: "octo/hello" } },
      { body: [{ id: 10 }] },
      { body: [{ id: 11 }] },
      { body: [{ id: 12 }] },
    ]);

    assert.deepEqual(
      await run({
        resource: "repository",
        operation: "create",
        repoName: "new-repo",
        private: false,
      }),
      { port: "out", data: { id: 10, name: "new-repo" } },
    );
    assert.deepEqual(
      await run({
        resource: "repository",
        operation: "create",
        owner: "my-org",
        repoName: "org-repo",
        private: true,
      }),
      { port: "out", data: { id: 11, name: "org-repo" } },
    );
    assert.deepEqual(
      await run({ resource: "repository", operation: "get", owner: "octo", repo: "hello" }),
      {
        port: "out",
        data: { id: 10, full_name: "octo/hello" },
      },
    );
    assert.deepEqual(
      await run({ resource: "repository", operation: "list", repoScope: "authenticated" }),
      { port: "out", data: [{ id: 10 }] },
    );
    assert.deepEqual(
      await run({ resource: "repository", operation: "list", repoScope: "user", owner: "octo" }),
      { port: "out", data: [{ id: 11 }] },
    );
    assert.deepEqual(
      await run({ resource: "repository", operation: "list", repoScope: "org", owner: "my-org" }),
      { port: "out", data: [{ id: 12 }] },
    );

    assert.equal(urlOf(calls[0]).pathname, "/api/v1/user/repos");
    assert.equal(urlOf(calls[1]).pathname, "/api/v1/orgs/my-org/repos");
    assert.deepEqual(bodyOf(calls[1]), { name: "org-repo", private: true });
    assert.equal(urlOf(calls[2]).pathname, "/api/v1/repos/octo/hello");
    assert.equal(urlOf(calls[3]).pathname, "/api/v1/user/repos");
    assert.equal(urlOf(calls[4]).pathname, "/api/v1/users/octo/repos");
    assert.equal(urlOf(calls[5]).pathname, "/api/v1/orgs/my-org/repos");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({
      resource: "issue",
      operation: "get",
      owner: "octo",
      repo: "hello",
      issueIndex: 7,
    });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Gitea error messages and status hints", async () => {
    mockFetch([{ status: 401, body: { message: "token is required" } }]);
    await assert.rejects(
      run({ resource: "issue", operation: "get", owner: "octo", repo: "hello", issueIndex: 7 }),
      /token is required.*did not accept the access token/,
    );

    mockFetch([{ status: 404, body: { message: "The target couldn't be found." } }]);
    await assert.rejects(
      run({ resource: "repository", operation: "get", owner: "octo", repo: "missing" }),
      /couldn't be found.*Check the owner, repository, or IDs/,
    );
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([{ status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(
      callGitea(access, { method: "GET", path: "/user" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /gt-secret-token/);
        assert.match(message, /did not accept the access token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run(
        { resource: "issue", operation: "get", owner: "octo", repo: "hello", issueIndex: 7 },
        null,
      ),
      /needs a Gitea credential/,
    );
  });
});

describe("gitea wrong base URL", () => {
  it("fails when a success answer is not JSON", async () => {
    mockFetch([{ status: 200, text: "<html></html>" }]);
    await assert.rejects(
      run({ resource: "issue", operation: "list", owner: "a", repo: "b" }),
      /not JSON\. Check that the Base URL ends with \/api\/v1/,
    );
  });

  it("adds the base URL hint to a 404 when the URL has no /api/v1", async () => {
    mockFetch([{ status: 404, text: "Not found" }]);
    await assert.rejects(
      run(
        { resource: "issue", operation: "list", owner: "a", repo: "b" },
        {
          type: GITEA_CREDENTIAL,
          data: { baseUrl: "https://gitea.example.com", accessToken: "x" },
        },
      ),
      /ends with \/api\/v1/,
    );
  });
});

describe("gitea error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = giteaErrorOf("GET /user", 403, { message: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /gt-secret-token/);
    assert.equal(error.status, 403);
  });
});
