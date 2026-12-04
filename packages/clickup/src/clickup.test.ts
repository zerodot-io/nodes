// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { CLICKUP_CREDENTIAL, callClickUp, clickupAccess, clickupErrorOf } from "./api";
import { clickupConfig } from "./config";
import { clickupCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { apiToken: "cu-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: CLICKUP_CREDENTIAL, data: { apiToken: "cu-secret-token" } };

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
  const definition = def("clickup.api");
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

describe("clickup config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(clickupConfig.safeParse({ resource: "task", operation: "getAll" }).success, false);
    assert.equal(clickupConfig.safeParse({ resource: "space", operation: "getAll" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["clickup.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["clickup.apiToken"],
    );
  });
});

describe("clickup credential", () => {
  it("needs the right type and a token", () => {
    assert.throws(() => clickupAccess(null), /needs a ClickUp API token credential/);
    assert.throws(
      () => clickupAccess({ type: CLICKUP_CREDENTIAL, data: { apiToken: " " } }),
      /no "apiToken"/,
    );
  });

  it("tests the token with the current user endpoint", async () => {
    const calls = mockFetch([{ body: { user: { id: 1 } } }]);
    await clickupCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/v2/user");
    assert.equal(headersOf(calls[0]).authorization, "cu-secret-token");
  });

  it("fails the test with the ClickUp message", async () => {
    mockFetch([{ status: 401, body: { err: "Token invalid", ECODE: "OAUTH_017" } }]);
    await assert.rejects(
      Promise.resolve(clickupCredential.test?.(credential as never)),
      /Token invalid.*did not accept the API token/,
    );
  });
});

describe("clickup requests", () => {
  it("creates a task", () => {
    const request = buildRequest(
      clickupConfig.parse({
        resource: "task",
        operation: "create",
        listId: "123",
        name: "Ship it",
        description: "Plain description",
        markdownContent: "**Bold**",
        status: "to do",
        priority: 2,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/v2/list/123/task",
      body: {
        name: "Ship it",
        description: "Plain description",
        markdown_content: "**Bold**",
        status: "to do",
        priority: 2,
      },
    });
  });

  it("gets a task", () => {
    const request = buildRequest(
      clickupConfig.parse({ resource: "task", operation: "get", taskId: "abc" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/v2/task/abc" });
  });

  it("gets many tasks", () => {
    const request = buildRequest(
      clickupConfig.parse({
        resource: "task",
        operation: "getMany",
        listId: "123",
        archived: true,
        page: 2,
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/v2/list/123/task",
      query: { archived: true, page: 2 },
    });
  });

  it("updates a task", () => {
    const request = buildRequest(
      clickupConfig.parse({
        resource: "task",
        operation: "update",
        taskId: "abc",
        name: "Updated",
        status: "in progress",
        priority: 1,
      }),
    );
    assert.deepEqual(request, {
      method: "PUT",
      path: "/api/v2/task/abc",
      body: { name: "Updated", status: "in progress", priority: 1 },
    });
  });

  it("deletes a task", () => {
    const request = buildRequest(
      clickupConfig.parse({ resource: "task", operation: "delete", taskId: "abc" }),
    );
    assert.deepEqual(request, { method: "DELETE", path: "/api/v2/task/abc" });
  });

  it("gets a list", () => {
    const request = buildRequest(
      clickupConfig.parse({ resource: "list", operation: "get", listId: "456" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/v2/list/456" });
  });

  it("gets all lists from a space", () => {
    const request = buildRequest(
      clickupConfig.parse({ resource: "list", operation: "getAll", spaceId: "789" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/v2/space/789/list" });
  });

  it("gets all lists from a folder", () => {
    const request = buildRequest(
      clickupConfig.parse({
        resource: "list",
        operation: "getAll",
        spaceId: "789",
        folderId: "321",
      }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/v2/folder/321/list" });
  });

  it("gets all lists from a folder without a space ID", () => {
    const request = buildRequest(
      clickupConfig.parse({ resource: "list", operation: "getAll", folderId: "321" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/v2/folder/321/list" });
  });

  it("marks Space ID as required only when no folder ID is set", () => {
    const meta = clickupConfig.shape.spaceId.meta() as {
      requiredWhenShown?: boolean;
      requiredWhen: unknown[];
    };
    assert.equal(meta.requiredWhenShown, undefined);
    assert.deepEqual(meta.requiredWhen[1], {
      resource: ["list"],
      folderId: [{ _cnd: { exists: false } }, ""],
    });
  });

  it("gets all spaces", () => {
    const request = buildRequest(
      clickupConfig.parse({ resource: "space", operation: "getAll", teamId: "team1" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/v2/team/team1/space" });
  });

  it("gets all folders", () => {
    const request = buildRequest(
      clickupConfig.parse({ resource: "folder", operation: "getAll", spaceId: "789" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/v2/space/789/folder" });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      clickupConfig.parse({ resource: "task", operation: "get", taskId: "a/b" }),
    );
    assert.equal(request.path, "/api/v2/task/a%2Fb");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () =>
        buildRequest(clickupConfig.parse({ resource: "task", operation: "create", listId: "123" })),
      /Task create needs a name|needs "name"/,
    );
    assert.throws(
      () => buildRequest(clickupConfig.parse({ resource: "task", operation: "get" })),
      /needs "taskId"/,
    );
    assert.throws(
      () => buildRequest(clickupConfig.parse({ resource: "space", operation: "getAll" })),
      /needs "teamId"/,
    );
  });
});

describe("clickup network calls", () => {
  it("sends auth header and JSON body", async () => {
    const calls = mockFetch([{ body: { id: "task1", name: "Ship it" } }]);
    const result = await run({
      resource: "task",
      operation: "create",
      listId: "123",
      name: "Ship it",
    });

    assert.equal(calls[0]?.url, "https://api.clickup.com/api/v2/list/123/task");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "cu-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(bodyOf(calls[0]), { name: "Ship it" });
    assert.deepEqual(result, { port: "out", data: { id: "task1", name: "Ship it" } });
  });

  it("runs get, getMany, update, and delete task operations", async () => {
    const calls = mockFetch([
      { body: { id: "task1" } },
      { body: { tasks: [{ id: "task1" }] } },
      { body: { id: "task1", name: "Updated" } },
      { body: {} },
    ]);

    assert.deepEqual(await run({ resource: "task", operation: "get", taskId: "task1" }), {
      port: "out",
      data: { id: "task1" },
    });
    assert.deepEqual(
      await run({
        resource: "task",
        operation: "getMany",
        listId: "123",
        archived: false,
        page: 0,
      }),
      { port: "out", data: { tasks: [{ id: "task1" }] } },
    );
    assert.deepEqual(
      await run({ resource: "task", operation: "update", taskId: "task1", name: "Updated" }),
      { port: "out", data: { id: "task1", name: "Updated" } },
    );
    assert.deepEqual(await run({ resource: "task", operation: "delete", taskId: "task1" }), {
      port: "out",
      data: {},
    });

    assert.equal(urlOf(calls[0]).pathname, "/api/v2/task/task1");
    assert.equal(urlOf(calls[1]).pathname, "/api/v2/list/123/task");
    assert.equal(urlOf(calls[1]).searchParams.get("archived"), "false");
    assert.equal(urlOf(calls[1]).searchParams.get("page"), "0");
    assert.equal(calls[2]?.init.method, "PUT");
    assert.equal(calls[3]?.init.method, "DELETE");
  });

  it("keeps only the first limit tasks of the page", async () => {
    const calls = mockFetch([{ body: { tasks: [{ id: "a" }, { id: "b" }, { id: "c" }] } }]);

    assert.deepEqual(
      await run({ resource: "task", operation: "getMany", listId: "123", limit: 2 }),
      { port: "out", data: { tasks: [{ id: "a" }, { id: "b" }] } },
    );
    assert.equal(urlOf(calls[0]).searchParams.has("limit"), false);
  });

  it("does not show listId for task get", () => {
    const meta = clickupConfig.shape.listId.meta() as { showWhen: unknown };
    const shown = (resource: string, operation: string) =>
      (meta.showWhen as { resource: string[]; operation: string[] }[]).some(
        (rule) => rule.resource.includes(resource) && rule.operation.includes(operation),
      );
    assert.equal(shown("task", "get"), false);
    assert.equal(shown("task", "getMany"), true);
    assert.equal(shown("list", "get"), true);
  });

  it("runs list, space, and folder operations", async () => {
    const calls = mockFetch([
      { body: { id: "list1" } },
      { body: { lists: [{ id: "list1" }] } },
      { body: { lists: [{ id: "list2" }] } },
      { body: { spaces: [{ id: "space1" }] } },
      { body: { folders: [{ id: "folder1" }] } },
    ]);

    assert.deepEqual(await run({ resource: "list", operation: "get", listId: "list1" }), {
      port: "out",
      data: { id: "list1" },
    });
    assert.deepEqual(await run({ resource: "list", operation: "getAll", spaceId: "space1" }), {
      port: "out",
      data: { lists: [{ id: "list1" }] },
    });
    assert.deepEqual(
      await run({ resource: "list", operation: "getAll", spaceId: "space1", folderId: "folder1" }),
      { port: "out", data: { lists: [{ id: "list2" }] } },
    );
    assert.deepEqual(await run({ resource: "space", operation: "getAll", teamId: "team1" }), {
      port: "out",
      data: { spaces: [{ id: "space1" }] },
    });
    assert.deepEqual(await run({ resource: "folder", operation: "getAll", spaceId: "space1" }), {
      port: "out",
      data: { folders: [{ id: "folder1" }] },
    });

    assert.equal(urlOf(calls[0]).pathname, "/api/v2/list/list1");
    assert.equal(urlOf(calls[1]).pathname, "/api/v2/space/space1/list");
    assert.equal(urlOf(calls[2]).pathname, "/api/v2/folder/folder1/list");
    assert.equal(urlOf(calls[3]).pathname, "/api/v2/team/team1/space");
    assert.equal(urlOf(calls[4]).pathname, "/api/v2/space/space1/folder");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "task", operation: "delete", taskId: "task1" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps ClickUp error shapes and status hints", async () => {
    mockFetch([{ status: 401, body: { err: "Token invalid", ECODE: "OAUTH_017" } }]);
    await assert.rejects(
      run({ resource: "task", operation: "get", taskId: "task1" }),
      /Token invalid.*did not accept the API token/,
    );

    mockFetch([{ status: 403, body: { err: "Team not authorized" } }]);
    await assert.rejects(
      run({ resource: "space", operation: "getAll", teamId: "team1" }),
      /Team not authorized.*may lack access/,
    );

    mockFetch([{ status: 429, body: { err: "Rate limit reached" } }]);
    await assert.rejects(
      run({ resource: "task", operation: "get", taskId: "task1" }),
      /rate limit reached/i,
    );
  });

  it("never leaks the API token in errors", async () => {
    mockFetch([{ status: 401, body: { err: "Unauthorized" } }]);
    await assert.rejects(
      callClickUp(access, { method: "GET", path: "/api/v2/user" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /cu-secret-token/);
        assert.match(message, /did not accept the API token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "task", operation: "get", taskId: "task1" }, null),
      /needs a ClickUp API token credential/,
    );
  });
});

describe("clickup error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = clickupErrorOf("GET /api/v2/user", 403, { err: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /cu-secret-token/);
    assert.equal(error.status, 403);
  });
});
