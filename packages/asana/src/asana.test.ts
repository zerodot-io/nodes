// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  ASANA_OAUTH2_CREDENTIAL,
  ASANA_PAT_CREDENTIAL,
  asanaToken,
  callAsana,
  callAsanaList,
} from "./api";
import { asanaConfig } from "./config";
import { asanaOAuth2, asanaOAuth2Credential, asanaPatCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const patCredential = { type: ASANA_PAT_CREDENTIAL, data: { apiToken: "pat-secret" } };
const oauthCredential = {
  type: ASANA_OAUTH2_CREDENTIAL,
  data: { accessToken: "oauth-secret" },
};

type Cred = { type: string; data: Record<string, unknown> };
type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; headers?: Record<string, string>; text?: string };

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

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

const run = async (config: Record<string, unknown>, credential: Cred | null = patCredential) => {
  const definition = def("asana.api");
  return await definition.run({
    config: definition.config.parse(config),
    input: null,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

afterEach(() => mock.restoreAll());

describe("asana config", () => {
  it("has the node and credentials", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["asana.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      [ASANA_PAT_CREDENTIAL, ASANA_OAUTH2_CREDENTIAL],
    );
  });

  it("rejects operations that do not belong to the resource", () => {
    assert.equal(
      asanaConfig.safeParse({ resource: "workspace", operation: "create" }).success,
      false,
    );
    assert.equal(
      asanaConfig.safeParse({ resource: "task", operation: "getMany", projectId: "p1" }).success,
      true,
    );
  });

  it("shows Project ID only for the operations that use it", () => {
    const meta = z.globalRegistry.get(asanaConfig.shape.projectId) as {
      showWhen: { resource: string[]; operation: string[] }[];
    };
    const shown = (resource: string, operation: string) =>
      meta.showWhen.some(
        (rule) => rule.resource.includes(resource) && rule.operation.includes(operation),
      );
    assert.equal(shown("task", "getMany"), true);
    assert.equal(shown("project", "get"), true);
    assert.equal(shown("project", "update"), true);
    assert.equal(shown("task", "get"), false);
    assert.equal(shown("task", "update"), false);
    assert.equal(shown("project", "getMany"), false);
  });

  it("requires task list filters", () => {
    const result = asanaConfig.safeParse({ resource: "task", operation: "getMany" });
    assert.equal(result.success, false);
  });

  it("accepts task list by project", () => {
    const result = asanaConfig.safeParse({
      resource: "task",
      operation: "getMany",
      projectId: "123",
    });
    assert.equal(result.success, true);
  });

  it("accepts task list by assignee and workspace", () => {
    const result = asanaConfig.safeParse({
      resource: "task",
      operation: "getMany",
      assignee: "me",
      workspace: "456",
    });
    assert.equal(result.success, true);
  });
});

describe("asana credentials", () => {
  it("resolves PAT and OAuth2 tokens", () => {
    assert.deepEqual(asanaToken(patCredential), { token: "pat-secret" });
    assert.deepEqual(asanaToken(oauthCredential), { token: "oauth-secret" });
  });

  it("rejects missing or wrong credentials", () => {
    assert.throws(() => asanaToken(null), /needs an Asana credential/);
    assert.throws(
      () => asanaToken({ type: ASANA_PAT_CREDENTIAL, data: { apiToken: " " } }),
      /no "apiToken"/,
    );
    assert.throws(
      () => asanaToken({ type: ASANA_OAUTH2_CREDENTIAL, data: { accessToken: "" } }),
      /not connected to an account/,
    );
  });

  it("builds OAuth2 config", () => {
    assert.deepEqual(asanaOAuth2({ scope: "tasks:read, projects:read" }), {
      authUrl: "https://app.asana.com/-/oauth_authorize",
      tokenUrl: "https://app.asana.com/-/oauth_token",
      scopes: ["tasks:read", "projects:read"],
      authentication: "body",
      pkce: true,
    });
  });

  it("tests PAT and OAuth2 against /users/me", async () => {
    const calls = mockFetch([
      { body: { data: { gid: "1", name: "Ada" } } },
      { body: { data: { gid: "1" } } },
    ]);
    await asanaPatCredential.test?.(patCredential as never);
    await asanaOAuth2Credential.test?.(oauthCredential as never);

    assert.equal(urlOf(calls[0]).pathname, "/api/1.0/users/me");
    assert.equal(urlOf(calls[0]).searchParams.get("opt_fields"), "gid,name");
    assert.equal(headersOf(calls[0]).authorization, "Bearer pat-secret");
    assert.equal(headersOf(calls[1]).authorization, "Bearer oauth-secret");
  });
});

describe("asana requests", () => {
  it("builds task create with wrapped data body", () => {
    const request = buildRequest(
      asanaConfig.parse({
        resource: "task",
        operation: "create",
        workspace: "w1",
        name: "Ship it",
        notes: "Details",
        assignee: "me",
        projectIds: "p1, p2",
        dueOn: "2026-12-31",
        dueAt: "2026-12-31T12:00:00Z",
        completed: false,
        optFields: "gid,name",
      }),
    );

    assert.deepEqual(request, {
      method: "POST",
      path: "/tasks",
      query: { opt_fields: "gid,name" },
      body: {
        data: {
          workspace: "w1",
          name: "Ship it",
          notes: "Details",
          assignee: "me",
          projects: ["p1", "p2"],
          due_on: "2026-12-31",
          due_at: "2026-12-31T12:00:00Z",
          completed: false,
        },
      },
    });
  });

  it("builds task getMany by project or assignee+workspace", () => {
    const byProject = buildRequest(
      asanaConfig.parse({ resource: "task", operation: "getMany", projectId: "p1" }),
    );
    assert.deepEqual(byProject, {
      method: "GET",
      path: "/tasks",
      query: { project: "p1" },
    });

    const byAssignee = buildRequest(
      asanaConfig.parse({
        resource: "task",
        operation: "getMany",
        assignee: "me",
        workspace: "w1",
      }),
    );
    assert.deepEqual(byAssignee, {
      method: "GET",
      path: "/tasks",
      query: { assignee: "me", workspace: "w1" },
    });
  });

  it("builds project requests", () => {
    const create = buildRequest(
      asanaConfig.parse({
        resource: "project",
        operation: "create",
        workspace: "w1",
        name: "Launch",
        notes: "Plan",
        color: "dark-green",
        archived: false,
        dueOn: "2026-12-31",
        startOn: "2026-12-01",
        privacySetting: "public_to_workspace",
      }),
    );
    assert.equal(create.method, "POST");
    assert.equal(create.path, "/projects");
    assert.deepEqual(create.body, {
      data: {
        workspace: "w1",
        name: "Launch",
        notes: "Plan",
        color: "dark-green",
        archived: false,
        due_on: "2026-12-31",
        start_on: "2026-12-01",
        privacy_setting: "public_to_workspace",
      },
    });

    const getMany = buildRequest(
      asanaConfig.parse({
        resource: "project",
        operation: "getMany",
        workspace: "w1",
        archived: true,
        optFields: "gid,name",
      }),
    );
    assert.deepEqual(getMany, {
      method: "GET",
      path: "/workspaces/w1/projects",
      query: { opt_fields: "gid,name", archived: true },
    });
  });

  it("builds workspace and user requests", () => {
    assert.deepEqual(
      buildRequest(asanaConfig.parse({ resource: "workspace", operation: "getMany" })),
      { method: "GET", path: "/workspaces", query: {} },
    );
    assert.deepEqual(
      buildRequest(asanaConfig.parse({ resource: "user", operation: "get", userId: "me" })),
      { method: "GET", path: "/users/me", query: {} },
    );
    assert.deepEqual(
      buildRequest(asanaConfig.parse({ resource: "user", operation: "getMany", workspace: "w1" })),
      { method: "GET", path: "/users", query: { workspace: "w1" } },
    );
  });
});

describe("asana api", () => {
  it("sends bearer auth and maps errors", async () => {
    const calls = mockFetch([{ status: 403, body: { errors: [{ message: "Forbidden" }] } }]);
    await assert.rejects(
      callAsana({ token: "secret" }, { method: "GET", path: "/users/me" }, options),
      /Asana GET \/users\/me failed \(403\)\. Forbidden\. Asana denied this action/,
    );
    assert.equal(headersOf(calls[0]).authorization, "Bearer secret");
  });

  it("retries 429 with Retry-After", async () => {
    const calls = mockFetch([
      {
        status: 429,
        body: { errors: [{ message: "Rate limited" }] },
        headers: { "retry-after": "0" },
      },
      { body: { data: { gid: "1" } } },
    ]);

    const answer = await callAsana(
      { token: "secret" },
      { method: "GET", path: "/users/me" },
      options,
    );
    assert.deepEqual(answer, { data: { gid: "1" } });
    assert.equal(calls.length, 2);
  });

  it("follows next_page.offset for lists", async () => {
    const calls = mockFetch([
      { body: { data: [{ gid: "1" }], next_page: { offset: "abc" } } },
      { body: { data: [{ gid: "2" }], next_page: null } },
    ]);

    const items = await callAsanaList(
      { token: "secret" },
      { method: "GET", path: "/tasks", query: { project: "p1" } },
      null,
      options,
    );

    assert.deepEqual(items, [{ gid: "1" }, { gid: "2" }]);
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "100");
    assert.equal(urlOf(calls[1]).searchParams.get("offset"), "abc");
  });
});

describe("asana node", () => {
  it("runs getMany and returns items", async () => {
    mockFetch([{ body: { data: [{ gid: "1", name: "Task" }], next_page: null } }]);
    const result = await run({
      resource: "task",
      operation: "getMany",
      projectId: "p1",
      returnAll: false,
      limit: 10,
    });
    assert.deepEqual(result, { port: "out", data: [{ gid: "1", name: "Task" }] });
  });

  it("runs get and returns the data object", async () => {
    mockFetch([{ body: { data: { gid: "1", name: "Task" } } }]);
    const result = await run({ resource: "task", operation: "get", taskId: "1" });
    assert.deepEqual(result, { port: "out", data: { gid: "1", name: "Task" } });
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "task", operation: "get", taskId: "1" }, null),
      /needs an Asana credential/,
    );
  });
});
