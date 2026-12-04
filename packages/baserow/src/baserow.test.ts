// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  BASEROW_CREDENTIAL,
  BaserowError,
  baserowAccess,
  baserowErrorOf,
  buildUrl,
  callBaserow,
  parseServerUrl,
} from "./api";
import { baserowConfig } from "./config";
import { baserowCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "https://api.baserow.io", token: "db-token-secret" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: BASEROW_CREDENTIAL,
  data: { baseUrl: "https://api.baserow.io", token: "db-token-secret" },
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

const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("baserow.api");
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

describe("baserow config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(baserowConfig.safeParse({ resource: "table", operation: "get" }).success, false);
    assert.equal(
      baserowConfig.safeParse({ resource: "row", operation: "list", tableId: 1 }).success,
      true,
    );
  });

  it("requires tableId, rowId, and data where needed", () => {
    assert.equal(baserowConfig.safeParse({ resource: "row", operation: "list" }).success, false);
    assert.equal(
      baserowConfig.safeParse({ resource: "row", operation: "get", tableId: 1 }).success,
      false,
    );
    assert.equal(
      baserowConfig.safeParse({ resource: "row", operation: "create", tableId: 1 }).success,
      false,
    );
    assert.equal(
      baserowConfig.safeParse({
        resource: "row",
        operation: "update",
        tableId: 1,
        rowId: 2,
        data: { field_1: "x" },
      }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["baserow.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["baserow.databaseToken"],
    );
  });
});

describe("baserow credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => baserowAccess(null), /needs a Baserow credential/);
    assert.throws(
      () =>
        baserowAccess({
          type: BASEROW_CREDENTIAL,
          data: { baseUrl: "https://api.baserow.io", token: "" },
        }),
      /no "token"/,
    );
    assert.throws(
      () =>
        baserowAccess({
          type: BASEROW_CREDENTIAL,
          data: { baseUrl: "", token: "token" },
        }),
      /no "baseUrl"/,
    );
  });

  it("normalizes the base URL", () => {
    const resolved = baserowAccess({
      type: BASEROW_CREDENTIAL,
      data: { baseUrl: "https://baserow.example.com/", token: "token" },
    });
    assert.equal(resolved.baseUrl, "https://baserow.example.com");
  });

  it("tests the credential by listing tables", async () => {
    const calls = mockFetch([{ body: [] }]);
    await baserowCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/database/tables/all-tables/");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0]).authorization, "Token db-token-secret");
  });

  it("fails the test with the Baserow message", async () => {
    mockFetch([{ status: 401, body: { error: "ERROR_NO_PERMISSION_TO_DATABASE" } }]);
    await assert.rejects(
      Promise.resolve(baserowCredential.test?.(credential as never)),
      /ERROR_NO_PERMISSION_TO_DATABASE.*did not accept the token/,
    );
  });
});

describe("baserow requests", () => {
  it("builds table and field requests", () => {
    assert.deepEqual(buildRequest(baserowConfig.parse({ resource: "table", operation: "list" })), {
      method: "GET",
      path: "/api/database/tables/all-tables/",
    });
    assert.deepEqual(
      buildRequest(baserowConfig.parse({ resource: "field", operation: "list", tableId: 7 })),
      { method: "GET", path: "/api/database/fields/table/7/" },
    );
  });

  it("builds row list requests with query params", () => {
    const request = buildRequest(
      baserowConfig.parse({
        resource: "row",
        operation: "list",
        tableId: 7,
        page: 2,
        size: 50,
        search: "hello",
        orderBy: "-field_1",
        filterType: "AND",
        userFieldNames: true,
        viewId: 3,
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/database/rows/table/7/",
      query: {
        page: 2,
        size: 50,
        search: "hello",
        order_by: "-field_1",
        filter_type: "AND",
        user_field_names: true,
        view_id: 3,
      },
    });
  });

  it("builds row get/create/update/delete requests", () => {
    assert.deepEqual(
      buildRequest(
        baserowConfig.parse({
          resource: "row",
          operation: "get",
          tableId: 7,
          rowId: 9,
          userFieldNames: true,
        }),
      ),
      {
        method: "GET",
        path: "/api/database/rows/table/7/9/",
        query: { user_field_names: true },
      },
    );

    assert.deepEqual(
      buildRequest(
        baserowConfig.parse({
          resource: "row",
          operation: "create",
          tableId: 7,
          data: { field_1: "Ada" },
          userFieldNames: true,
          sendWebhookEvents: false,
        }),
      ),
      {
        method: "POST",
        path: "/api/database/rows/table/7/",
        query: { user_field_names: true, send_webhook_events: false },
        body: { field_1: "Ada" },
      },
    );

    assert.deepEqual(
      buildRequest(
        baserowConfig.parse({
          resource: "row",
          operation: "update",
          tableId: 7,
          rowId: 9,
          data: { field_1: "Grace" },
          sendWebhookEvents: true,
        }),
      ),
      {
        method: "PATCH",
        path: "/api/database/rows/table/7/9/",
        query: { user_field_names: undefined, send_webhook_events: true },
        body: { field_1: "Grace" },
      },
    );

    assert.deepEqual(
      buildRequest(
        baserowConfig.parse({
          resource: "row",
          operation: "delete",
          tableId: 7,
          rowId: 9,
          sendWebhookEvents: true,
        }),
      ),
      {
        method: "DELETE",
        path: "/api/database/rows/table/7/9/",
        query: { send_webhook_events: true },
      },
    );
  });
});

describe("baserow URL", () => {
  it("drops a trailing /api, a query, and a hash from the server URL", () => {
    assert.equal(parseServerUrl("https://api.baserow.io/api/"), "https://api.baserow.io");
    assert.equal(
      parseServerUrl("https://example.com/baserow/?a=1#b"),
      "https://example.com/baserow",
    );
  });

  it("keeps a sub-path in the server URL", () => {
    assert.equal(
      buildUrl("https://example.com/baserow", "/api/database/tables/all-tables/"),
      "https://example.com/baserow/api/database/tables/all-tables/",
    );
  });
});

describe("baserow network calls", () => {
  it("authenticates and runs a row get", async () => {
    const calls = mockFetch([{ body: { id: 9, field_1: "Ada" } }]);
    const result = await run({ resource: "row", operation: "get", tableId: 7, rowId: 9 });

    assert.equal(calls.length, 1);
    assert.equal(urlOf(calls[0]).pathname, "/api/database/rows/table/7/9/");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0]).authorization, "Token db-token-secret");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(result, { port: "out", data: { id: 9, field_1: "Ada" } });
  });

  it("paginates row list when returnAll is enabled", async () => {
    const calls = mockFetch([
      {
        body: {
          count: 3,
          next: "https://api.baserow.io/api/database/rows/table/7/?page=2",
          previous: null,
          results: [{ id: 1 }, { id: 2 }],
        },
      },
      {
        body: {
          count: 3,
          next: null,
          previous: "https://api.baserow.io/api/database/rows/table/7/?page=1",
          results: [{ id: 3 }],
        },
      },
    ]);

    const result = await run({
      resource: "row",
      operation: "list",
      tableId: 7,
      returnAll: true,
      size: 2,
    });

    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[0]).searchParams.get("page"), "1");
    assert.equal(urlOf(calls[0]).searchParams.get("size"), "2");
    assert.equal(urlOf(calls[1]).searchParams.get("page"), "2");
    assert.deepEqual(result, {
      port: "out",
      data: { count: 3, next: null, previous: null, results: [{ id: 1 }, { id: 2 }, { id: 3 }] },
    });
  });

  it("respects limit when returnAll is enabled", async () => {
    const calls = mockFetch([
      {
        body: {
          count: 3,
          next: "https://api.baserow.io/api/database/rows/table/7/?page=2",
          previous: null,
          results: [{ id: 1 }, { id: 2 }],
        },
      },
    ]);

    const result = await run({
      resource: "row",
      operation: "list",
      tableId: 7,
      returnAll: true,
      size: 2,
      limit: 2,
    });

    assert.equal(calls.length, 1);
    assert.deepEqual(result, {
      port: "out",
      data: { count: 3, next: null, previous: null, results: [{ id: 1 }, { id: 2 }] },
    });
  });

  it("returns success for a 204 delete", async () => {
    const calls = mockFetch([{ status: 204 }]);
    const result = await run({ resource: "row", operation: "delete", tableId: 7, rowId: 9 });
    assert.equal(calls[0]?.init.method, "DELETE");
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Baserow error shapes and status hints", async () => {
    mockFetch([{ status: 401, body: { error: "ERROR_NO_PERMISSION_TO_DATABASE" } }]);
    await assert.rejects(
      run({ resource: "table", operation: "list" }),
      /ERROR_NO_PERMISSION_TO_DATABASE.*did not accept the token/,
    );

    mockFetch([{ status: 404, body: { detail: "The requested row does not exist." } }]);
    await assert.rejects(
      run({ resource: "row", operation: "get", tableId: 7, rowId: 9 }),
      /The requested row does not exist.*could not find the requested resource/,
    );
  });

  it("never leaks the token in errors", async () => {
    mockFetch([{ status: 401, body: { error: "Unauthorized" } }]);
    await assert.rejects(
      callBaserow(access, { method: "GET", path: "/api/database/tables/all-tables/" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /db-token-secret/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "table", operation: "list" }, null),
      /needs a Baserow credential/,
    );
  });
});

describe("baserow error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = baserowErrorOf("GET /api/database/tables/all-tables/", 403, {
      detail: "Forbidden",
    });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /db-token-secret/);
    assert.equal(error.status, 403);
    assert.ok(error instanceof BaserowError);
  });
});
