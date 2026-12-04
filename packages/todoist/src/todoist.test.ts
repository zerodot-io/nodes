// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callTodoist, TODOIST_CREDENTIAL, todoistAccess, todoistErrorOf } from "./api";
import { todoistConfig } from "./config";
import { todoistCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { apiToken: "todoist-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: TODOIST_CREDENTIAL, data: { apiToken: "todoist-secret-token" } };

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
  const definition = def("todoist.api");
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

describe("todoist config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      todoistConfig.safeParse({ resource: "task", operation: "unknown" }).success,
      false,
    );
    assert.equal(todoistConfig.safeParse({ resource: "task", operation: "getMany" }).success, true);
  });

  it("validates comment getMany/create requires exactly one of taskId or projectId", () => {
    assert.equal(
      todoistConfig.safeParse({ resource: "comment", operation: "getMany" }).success,
      false,
    );
    assert.equal(
      todoistConfig.safeParse({ resource: "comment", operation: "getMany", taskId: "123" }).success,
      true,
    );
    assert.equal(
      todoistConfig.safeParse({ resource: "comment", operation: "getMany", projectId: "456" })
        .success,
      true,
    );
    assert.equal(
      todoistConfig.safeParse({
        resource: "comment",
        operation: "getMany",
        taskId: "123",
        projectId: "456",
      }).success,
      false,
    );

    assert.equal(
      todoistConfig.safeParse({ resource: "comment", operation: "create", content: "Hi" }).success,
      false,
    );
    assert.equal(
      todoistConfig.safeParse({
        resource: "comment",
        operation: "create",
        content: "Hi",
        taskId: "123",
      }).success,
      true,
    );
  });

  it("validates task move requires exactly one destination", () => {
    assert.equal(
      todoistConfig.safeParse({ resource: "task", operation: "move", taskId: "1" }).success,
      false,
    );
    assert.equal(
      todoistConfig.safeParse({
        resource: "task",
        operation: "move",
        taskId: "1",
        projectId: "p1",
      }).success,
      true,
    );
    assert.equal(
      todoistConfig.safeParse({
        resource: "task",
        operation: "move",
        taskId: "1",
        projectId: "p1",
        sectionId: "s1",
      }).success,
      false,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["todoist.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["todoist.apiToken"],
    );
  });
});

describe("todoist credential", () => {
  it("needs the right type and a token", () => {
    assert.throws(() => todoistAccess(null), /needs a Todoist API token credential/);
    assert.throws(
      () => todoistAccess({ type: TODOIST_CREDENTIAL, data: { apiToken: " " } }),
      /no "apiToken"/,
    );
  });

  it("tests the token with the projects endpoint", async () => {
    const calls = mockFetch([{ body: { results: [], next_cursor: null } }]);
    await todoistCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/v1/projects");
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "1");
    assert.equal(headersOf(calls[0]).authorization, "Bearer todoist-secret-token");
  });

  it("fails the test with the Todoist message", async () => {
    mockFetch([{ status: 401, body: { error: "Unauthorized", error_tag: "AUTH_INVALID_TOKEN" } }]);
    await assert.rejects(
      Promise.resolve(todoistCredential.test?.(credential as never)),
      /Unauthorized.*did not accept the API token/,
    );
  });
});

describe("todoist requests", () => {
  it("creates a task", () => {
    const request = buildRequest(
      todoistConfig.parse({
        resource: "task",
        operation: "create",
        content: "Buy milk",
        description: "2%",
        projectId: "proj-1",
        sectionId: "sec-1",
        labels: ["home", "errands"],
        priority: 4,
        dueString: "tomorrow at 12",
        duration: 30,
        durationUnit: "minute",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/v1/tasks",
      body: {
        content: "Buy milk",
        description: "2%",
        project_id: "proj-1",
        section_id: "sec-1",
        labels: ["home", "errands"],
        priority: 4,
        due_string: "tomorrow at 12",
        duration: 30,
        duration_unit: "minute",
      },
    });
  });

  it("closes a task", () => {
    const request = buildRequest(
      todoistConfig.parse({ resource: "task", operation: "close", taskId: "task-1" }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/v1/tasks/task-1/close",
    });
  });

  it("moves a task", () => {
    const request = buildRequest(
      todoistConfig.parse({
        resource: "task",
        operation: "move",
        taskId: "task-1",
        sectionId: "sec-2",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/v1/tasks/task-1/move",
      body: { section_id: "sec-2" },
    });
  });

  it("sends Order on section update as section_order", () => {
    const request = buildRequest(
      todoistConfig.parse({
        resource: "section",
        operation: "update",
        sectionId: "sec-1",
        order: 3,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/v1/sections/sec-1",
      body: { section_order: 3 },
    });
  });

  it("prefers Section Order over Order on section update", () => {
    const request = buildRequest(
      todoistConfig.parse({
        resource: "section",
        operation: "update",
        sectionId: "sec-1",
        sectionOrder: 5,
        order: 3,
      }),
    );
    assert.deepEqual(request.body, { section_order: 5 });
  });

  it("lists comments by task", () => {
    const request = buildRequest(
      todoistConfig.parse({
        resource: "comment",
        operation: "getMany",
        taskId: "task-1",
        limit: 10,
        cursor: "abc",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/v1/comments",
      query: { task_id: "task-1", limit: 10, cursor: "abc" },
    });
  });

  it("encodes IDs in paths", () => {
    const request = buildRequest(
      todoistConfig.parse({ resource: "task", operation: "get", taskId: "a/b c" }),
    );
    assert.equal(request.path, "/api/v1/tasks/a%2Fb%20c");
  });
});

describe("todoist network calls", () => {
  it("sends bearer auth and JSON body", async () => {
    const calls = mockFetch([{ body: { id: "task-1", content: "Buy milk" } }]);
    const result = await run({
      resource: "task",
      operation: "create",
      content: "Buy milk",
    });

    assert.equal(calls[0]?.url, "https://api.todoist.com/api/v1/tasks");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer todoist-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(bodyOf(calls[0]), { content: "Buy milk" });
    assert.deepEqual(result, { port: "out", data: { id: "task-1", content: "Buy milk" } });
  });

  it("returns success for a 204 response", async () => {
    const calls = mockFetch([{ status: 204 }]);
    const result = await run({
      resource: "task",
      operation: "close",
      taskId: "task-1",
    });

    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(urlOf(calls[0]).pathname, "/api/v1/tasks/task-1/close");
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Todoist error shapes and status hints", async () => {
    mockFetch([{ status: 404, body: { error: "Task not found", error_tag: "TASK_NOT_FOUND" } }]);
    await assert.rejects(
      run({ resource: "task", operation: "get", taskId: "missing" }),
      /Task not found.*could not find/,
    );

    mockFetch([{ status: 429, body: { error: "Rate limited" } }]);
    await assert.rejects(run({ resource: "task", operation: "get", taskId: "1" }), /rate limit/i);
  });

  it("never leaks the API token in errors", async () => {
    mockFetch([{ status: 401, body: { error: "Unauthorized" } }]);
    await assert.rejects(
      callTodoist(access, { method: "GET", path: "/api/v1/projects" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /todoist-secret-token/);
        assert.match(message, /did not accept the API token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "task", operation: "get", taskId: "task-1" }, null),
      /needs a Todoist API token credential/,
    );
  });
});

describe("todoist error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = todoistErrorOf("GET /api/v1/projects", 403, { error: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /todoist-secret-token/);
    assert.equal(error.status, 403);
  });
});
