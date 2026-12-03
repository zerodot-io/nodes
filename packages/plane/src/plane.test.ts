// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callPlane, PLANE_CREDENTIAL, planeAccess, planeErrorOf } from "./api";
import { planeConfig } from "./config";
import { planeCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { apiKey: "plane-secret-key", baseUrl: "https://api.plane.so" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: PLANE_CREDENTIAL,
  data: { apiKey: "plane-secret-key", baseUrl: "https://api.plane.so" },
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
  const definition = def("plane.api");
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

describe("plane config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      planeConfig.safeParse({ resource: "project", operation: "create" }).success,
      false,
    );
    assert.equal(
      planeConfig.safeParse({
        resource: "issue",
        operation: "list",
        workspaceSlug: "my-team",
        projectId: "proj-1",
      }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["plane.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["plane.apiKey"],
    );
  });
});

describe("plane credential", () => {
  it("needs the right type and an API key", () => {
    assert.throws(() => planeAccess(null), /needs a Plane API key credential/);
    assert.throws(
      () => planeAccess({ type: PLANE_CREDENTIAL, data: { apiKey: " " } }),
      /no "apiKey"/,
    );
  });

  it("validates the base URL", () => {
    assert.throws(
      () =>
        planeAccess({
          type: PLANE_CREDENTIAL,
          data: { apiKey: "k", baseUrl: "ftp://plane.example.com" },
        }),
      /baseUrl.*must start with http/,
    );
  });

  it("normalizes the base URL", () => {
    const resolved = planeAccess({
      type: PLANE_CREDENTIAL,
      data: { apiKey: "k", baseUrl: "https://plane.example.com///" },
    });
    assert.equal(resolved.baseUrl, "https://plane.example.com");
  });

  it("tests the key with the current user endpoint", async () => {
    const calls = mockFetch([{ body: { id: "user-1" } }]);
    await planeCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/v2/users/me/");
    assert.equal(headersOf(calls[0])["X-API-Key"], "plane-secret-key");
  });

  it("fails the test with the Plane message", async () => {
    mockFetch([{ status: 401, body: { detail: "Authentication credentials were not provided." } }]);
    await assert.rejects(
      Promise.resolve(planeCredential.test?.(credential as never)),
      /Authentication credentials.*did not accept the API key/,
    );
  });
});

describe("plane requests", () => {
  it("lists projects", () => {
    const request = buildRequest(
      planeConfig.parse({
        resource: "project",
        operation: "list",
        workspaceSlug: "my-team",
        perPage: 50,
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/v2/workspaces/my-team/projects/",
      query: { per_page: 50 },
    });
  });

  it("gets a project", () => {
    const request = buildRequest(
      planeConfig.parse({
        resource: "project",
        operation: "get",
        workspaceSlug: "my-team",
        projectId: "proj-1",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/v2/workspaces/my-team/projects/proj-1/",
    });
  });

  it("creates an issue", () => {
    const request = buildRequest(
      planeConfig.parse({
        resource: "issue",
        operation: "create",
        workspaceSlug: "my-team",
        projectId: "proj-1",
        name: "Fix bug",
        descriptionHtml: "<p>Details</p>",
        priority: "high",
        stateId: "state-1",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/v2/workspaces/my-team/projects/proj-1/work-items/",
      body: {
        name: "Fix bug",
        description_html: "<p>Details</p>",
        priority: "high",
        state_id: "state-1",
      },
    });
  });

  it("gets an issue", () => {
    const request = buildRequest(
      planeConfig.parse({
        resource: "issue",
        operation: "get",
        workspaceSlug: "my-team",
        projectId: "proj-1",
        issueId: "issue-1",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/v2/workspaces/my-team/projects/proj-1/work-items/issue-1/",
    });
  });

  it("lists issues", () => {
    const request = buildRequest(
      planeConfig.parse({
        resource: "issue",
        operation: "list",
        workspaceSlug: "my-team",
        projectId: "proj-1",
        perPage: 25,
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/v2/workspaces/my-team/projects/proj-1/work-items/",
      query: { per_page: 25 },
    });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      planeConfig.parse({
        resource: "issue",
        operation: "get",
        workspaceSlug: "my/team",
        projectId: "proj/1",
        issueId: "issue/1",
      }),
    );
    assert.equal(
      request.path,
      "/api/v2/workspaces/my%2Fteam/projects/proj%2F1/work-items/issue%2F1/",
    );
  });

  it("fails for missing required fields", () => {
    assert.equal(
      planeConfig.safeParse({
        resource: "project",
        operation: "list",
      }).success,
      false,
    );
    assert.throws(
      () =>
        buildRequest(
          planeConfig.parse({
            resource: "issue",
            operation: "create",
            workspaceSlug: "my-team",
            projectId: "proj-1",
          }),
        ),
      /Issue create needs a name|needs "name"/,
    );
    assert.equal(
      planeConfig.safeParse({
        resource: "issue",
        operation: "get",
        workspaceSlug: "my-team",
        projectId: "proj-1",
      }).success,
      false,
    );
  });
});

describe("plane network calls", () => {
  it("sends auth header and JSON body", async () => {
    const calls = mockFetch([{ body: { id: "issue-1", name: "Fix bug" } }]);
    const result = await run({
      resource: "issue",
      operation: "create",
      workspaceSlug: "my-team",
      projectId: "proj-1",
      name: "Fix bug",
      priority: "high",
    });

    assert.equal(
      calls[0]?.url,
      "https://api.plane.so/api/v2/workspaces/my-team/projects/proj-1/work-items/",
    );
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0])["X-API-Key"], "plane-secret-key");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(bodyOf(calls[0]), { name: "Fix bug", priority: "high" });
    assert.deepEqual(result, { port: "out", data: { id: "issue-1", name: "Fix bug" } });
  });

  it("runs project and issue read operations", async () => {
    const calls = mockFetch([
      { body: { data: [{ id: "proj-1" }] } },
      { body: { id: "proj-1", name: "Project" } },
      { body: { id: "issue-1", name: "Issue" } },
      { body: { data: [{ id: "issue-1" }] } },
    ]);

    assert.deepEqual(
      await run({ resource: "project", operation: "list", workspaceSlug: "my-team", perPage: 10 }),
      { port: "out", data: { data: [{ id: "proj-1" }] } },
    );
    assert.deepEqual(
      await run({
        resource: "project",
        operation: "get",
        workspaceSlug: "my-team",
        projectId: "proj-1",
      }),
      { port: "out", data: { id: "proj-1", name: "Project" } },
    );
    assert.deepEqual(
      await run({
        resource: "issue",
        operation: "get",
        workspaceSlug: "my-team",
        projectId: "proj-1",
        issueId: "issue-1",
      }),
      { port: "out", data: { id: "issue-1", name: "Issue" } },
    );
    assert.deepEqual(
      await run({
        resource: "issue",
        operation: "list",
        workspaceSlug: "my-team",
        projectId: "proj-1",
      }),
      { port: "out", data: { data: [{ id: "issue-1" }] } },
    );

    assert.equal(urlOf(calls[0]).pathname, "/api/v2/workspaces/my-team/projects/");
    assert.equal(urlOf(calls[0]).searchParams.get("per_page"), "10");
    assert.equal(urlOf(calls[1]).pathname, "/api/v2/workspaces/my-team/projects/proj-1/");
    assert.equal(
      urlOf(calls[2]).pathname,
      "/api/v2/workspaces/my-team/projects/proj-1/work-items/issue-1/",
    );
    assert.equal(
      urlOf(calls[3]).pathname,
      "/api/v2/workspaces/my-team/projects/proj-1/work-items/",
    );
  });

  it("supports a self-hosted base URL", async () => {
    const calls = mockFetch([{ body: { data: [] } }]);
    await run(
      { resource: "project", operation: "list", workspaceSlug: "my-team" },
      {
        type: PLANE_CREDENTIAL,
        data: { apiKey: "plane-secret-key", baseUrl: "https://plane.example.com/base/" },
      },
    );
    assert.equal(
      calls[0]?.url,
      "https://plane.example.com/base/api/v2/workspaces/my-team/projects/",
    );
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({
      resource: "issue",
      operation: "get",
      workspaceSlug: "my-team",
      projectId: "proj-1",
      issueId: "issue-1",
    });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Plane error shapes and status hints", async () => {
    mockFetch([{ status: 401, body: { detail: "Invalid token" } }]);
    await assert.rejects(
      run({ resource: "project", operation: "list", workspaceSlug: "my-team" }),
      /Invalid token.*did not accept the API key/,
    );

    mockFetch([
      {
        status: 404,
        body: {
          type: "not_found",
          code: "not_found",
          detail: "No project matches the given query.",
        },
      },
    ]);
    await assert.rejects(
      run({
        resource: "project",
        operation: "get",
        workspaceSlug: "my-team",
        projectId: "missing",
      }),
      /No project matches.*could not find the requested resource/,
    );

    mockFetch([
      {
        status: 400,
        body: {
          type: "invalid_request",
          detail: "The request body failed validation.",
          errors: [{ field: "name", message: "This field is required." }],
        },
      },
    ]);
    await assert.rejects(
      run({
        resource: "issue",
        operation: "create",
        workspaceSlug: "my-team",
        projectId: "proj-1",
        name: "x",
      }),
      /name: This field is required/,
    );
  });

  it("never leaks the API key in errors", async () => {
    mockFetch([{ status: 401, body: { detail: "Unauthorized" } }]);
    await assert.rejects(
      callPlane(access, { method: "GET", path: "/api/v2/users/me/" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /plane-secret-key/);
        assert.match(message, /did not accept the API key/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "project", operation: "list", workspaceSlug: "my-team" }, null),
      /needs a Plane API key credential/,
    );
  });
});

describe("plane error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = planeErrorOf("GET /api/v2/users/me/", 403, { detail: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /plane-secret-key/);
    assert.equal(error.status, 403);
  });
});
