// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  AIRTABLE_CREDENTIAL,
  airtableAccess,
  airtableErrorOf,
  buildUrl,
  callAirtable,
} from "./api";
import { airtableConfig } from "./config";
import { airtableCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000, retries: 0 };
const access = { accessToken: "airtable-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: AIRTABLE_CREDENTIAL,
  data: { accessToken: "airtable-secret-token" },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; text?: string; headers?: Record<string, string> };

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
  const definition = def("airtable.api");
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

describe("airtable config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      airtableConfig.safeParse({ resource: "record", operation: "unknown" }).success,
      false,
    );
    assert.equal(
      airtableConfig.safeParse({
        resource: "record",
        operation: "list",
        baseId: "app123",
        tableIdOrName: "Tasks",
      }).success,
      true,
    );
  });

  it("requires base, table, and operation-specific fields", () => {
    assert.equal(
      airtableConfig.safeParse({
        resource: "record",
        operation: "get",
        baseId: "app",
        tableIdOrName: "T",
      }).success,
      false,
    );
    assert.equal(
      airtableConfig.safeParse({
        resource: "record",
        operation: "create",
        baseId: "app",
        tableIdOrName: "T",
      }).success,
      false,
    );
    assert.equal(
      airtableConfig.safeParse({
        resource: "record",
        operation: "create",
        baseId: "app",
        tableIdOrName: "T",
        fields: { Name: "Ada" },
      }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["airtable.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["airtable.personalAccessToken"],
    );
  });
});

describe("airtable credential", () => {
  it("needs the right type and a token", () => {
    assert.throws(() => airtableAccess(null), /needs an Airtable Personal Access Token credential/);
    assert.throws(
      () => airtableAccess({ type: AIRTABLE_CREDENTIAL, data: { accessToken: " " } }),
      /no "accessToken"/,
    );
  });

  it("tests the token with whoami", async () => {
    const calls = mockFetch([{ body: { id: "usr123", scopes: ["data.records:read"] } }]);
    await airtableCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v0/meta/whoami");
    assert.equal(headersOf(calls[0]).authorization, "Bearer airtable-secret-token");
  });

  it("fails the test with the Airtable message", async () => {
    mockFetch([
      {
        status: 401,
        body: { error: { type: "AUTHENTICATION_REQUIRED", message: "Invalid token" } },
      },
    ]);
    await assert.rejects(
      Promise.resolve(airtableCredential.test?.(credential as never)),
      /Invalid token.*did not accept the access token/,
    );
  });
});

describe("airtable url building", () => {
  it("builds repeated query params", () => {
    const url = buildUrl("https://api.airtable.com/v0", "/app/T", {
      "records[]": ["recA", "recB"],
      "fields[]": ["Name", "Status"],
      view: "Grid",
    });
    const parsed = new URL(url);
    assert.deepEqual(parsed.searchParams.getAll("records[]"), ["recA", "recB"]);
    assert.deepEqual(parsed.searchParams.getAll("fields[]"), ["Name", "Status"]);
    assert.equal(parsed.searchParams.get("view"), "Grid");
  });
});

describe("airtable requests", () => {
  it("builds a list request", () => {
    const request = buildRequest(
      airtableConfig.parse({
        resource: "record",
        operation: "list",
        baseId: "app123",
        tableIdOrName: "Tasks",
        filterByFormula: "{Done}=1",
        view: "Grid",
        maxRecords: 50,
        pageSize: 25,
        selectFields: ["Name", "Status"],
        returnFieldsByFieldId: true,
        sort: '[{"field":"Name","direction":"asc"}]',
      }),
    );
    assert.equal(request.method, "GET");
    assert.equal(request.path, "/app123/Tasks");
    assert.equal(request.query?.filterByFormula, "{Done}=1");
    assert.equal(request.query?.view, "Grid");
    assert.equal(request.query?.maxRecords, 50);
    assert.equal(request.query?.pageSize, 25);
    assert.deepEqual(request.query?.["fields[]"], ["Name", "Status"]);
    assert.equal(request.query?.returnFieldsByFieldId, true);
    assert.equal(request.query?.["sort[0][field]"], "Name");
    assert.equal(request.query?.["sort[0][direction]"], "asc");
  });

  it("builds a get request", () => {
    const request = buildRequest(
      airtableConfig.parse({
        resource: "record",
        operation: "get",
        baseId: "app123",
        tableIdOrName: "Tasks",
        recordId: "rec456",
        returnFieldsByFieldId: true,
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/app123/Tasks/rec456",
      query: { returnFieldsByFieldId: true },
    });
  });

  it("builds a create request", () => {
    const request = buildRequest(
      airtableConfig.parse({
        resource: "record",
        operation: "create",
        baseId: "app123",
        tableIdOrName: "Tasks",
        fields: { Name: "Ada", Done: false },
        typecast: true,
        returnFieldsByFieldId: true,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/app123/Tasks",
      body: {
        fields: { Name: "Ada", Done: false },
        typecast: true,
        returnFieldsByFieldId: true,
      },
    });
  });

  it("builds an update request", () => {
    const request = buildRequest(
      airtableConfig.parse({
        resource: "record",
        operation: "update",
        baseId: "app123",
        tableIdOrName: "Tasks",
        recordId: "rec456",
        fields: { Done: true },
        typecast: true,
      }),
    );
    assert.deepEqual(request, {
      method: "PATCH",
      path: "/app123/Tasks/rec456",
      body: { fields: { Done: true }, typecast: true },
    });
  });

  it("builds a delete request with repeated records[] query param", () => {
    const request = buildRequest(
      airtableConfig.parse({
        resource: "record",
        operation: "delete",
        baseId: "app123",
        tableIdOrName: "Tasks",
        recordId: "rec456",
      }),
    );
    assert.deepEqual(request, {
      method: "DELETE",
      path: "/app123/Tasks",
      query: { "records[]": ["rec456"] },
    });
  });

  it("encodes path segments", () => {
    const request = buildRequest(
      airtableConfig.parse({
        resource: "record",
        operation: "get",
        baseId: "app/123",
        tableIdOrName: "My Table",
        recordId: "rec/456",
      }),
    );
    assert.equal(request.path, "/app%2F123/My%20Table/rec%2F456");
  });

  it("rejects invalid sort JSON", () => {
    assert.throws(
      () =>
        buildRequest(
          airtableConfig.parse({
            resource: "record",
            operation: "list",
            baseId: "app123",
            tableIdOrName: "Tasks",
            sort: "not-json",
          }),
        ),
      /needs "sort" to be valid JSON/,
    );
  });
});

describe("airtable network calls", () => {
  it("sends bearer auth and JSON body for create", async () => {
    const calls = mockFetch([
      { body: { id: "rec456", fields: { Name: "Ada" }, createdTime: "2026-01-01T00:00:00.000Z" } },
    ]);
    const result = await run({
      resource: "record",
      operation: "create",
      baseId: "app123",
      tableIdOrName: "Tasks",
      fields: { Name: "Ada" },
    });

    assert.equal(calls[0]?.url, "https://api.airtable.com/v0/app123/Tasks");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer airtable-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { fields: { Name: "Ada" } });
    assert.deepEqual(result, {
      port: "out",
      data: { id: "rec456", fields: { Name: "Ada" }, createdTime: "2026-01-01T00:00:00.000Z" },
    });
  });

  it("runs get, update, delete operations", async () => {
    const calls = mockFetch([
      { body: { id: "rec456", fields: { Name: "Ada" } } },
      { body: { id: "rec456", fields: { Done: true } } },
      { body: { records: [{ id: "rec456", deleted: true }] } },
    ]);

    assert.deepEqual(
      await run({
        resource: "record",
        operation: "get",
        baseId: "app123",
        tableIdOrName: "Tasks",
        recordId: "rec456",
      }),
      { port: "out", data: { id: "rec456", fields: { Name: "Ada" } } },
    );
    assert.deepEqual(
      await run({
        resource: "record",
        operation: "update",
        baseId: "app123",
        tableIdOrName: "Tasks",
        recordId: "rec456",
        fields: { Done: true },
      }),
      { port: "out", data: { id: "rec456", fields: { Done: true } } },
    );
    assert.deepEqual(
      await run({
        resource: "record",
        operation: "delete",
        baseId: "app123",
        tableIdOrName: "Tasks",
        recordId: "rec456",
      }),
      { port: "out", data: { records: [{ id: "rec456", deleted: true }] } },
    );

    assert.equal(urlOf(calls[0]).pathname, "/v0/app123/Tasks/rec456");
    assert.equal(calls[1]?.init.method, "PATCH");
    assert.equal(calls[2]?.init.method, "DELETE");
    assert.deepEqual(urlOf(calls[2]).searchParams.getAll("records[]"), ["rec456"]);
  });

  it("lists a single page when returnAll is false", async () => {
    const calls = mockFetch([{ body: { records: [{ id: "rec1" }], offset: "itr123" } }]);
    const result = await run({
      resource: "record",
      operation: "list",
      baseId: "app123",
      tableIdOrName: "Tasks",
      pageSize: 10,
    });
    assert.deepEqual(result, {
      port: "out",
      data: { records: [{ id: "rec1" }], offset: "itr123" },
    });
    assert.equal(urlOf(calls[0]).searchParams.get("pageSize"), "10");
  });

  it("paginates when returnAll is true", async () => {
    const calls = mockFetch([
      { body: { records: [{ id: "rec1" }], offset: "itr123" } },
      { body: { records: [{ id: "rec2" }] } },
    ]);
    const result = await run({
      resource: "record",
      operation: "list",
      baseId: "app123",
      tableIdOrName: "Tasks",
      returnAll: true,
      limit: 100,
    });
    assert.deepEqual(result, { port: "out", data: { records: [{ id: "rec1" }, { id: "rec2" }] } });
    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[1]).searchParams.get("offset"), "itr123");
  });

  it("respects limit when returnAll is true", async () => {
    const calls = mockFetch([
      { body: { records: [{ id: "rec1" }, { id: "rec2" }], offset: "itr123" } },
      { body: { records: [{ id: "rec3" }] } },
    ]);
    const result = await run({
      resource: "record",
      operation: "list",
      baseId: "app123",
      tableIdOrName: "Tasks",
      returnAll: true,
      limit: 2,
    });
    assert.deepEqual(result, { port: "out", data: { records: [{ id: "rec1" }, { id: "rec2" }] } });
    assert.equal(calls.length, 1);
  });

  it("uses pageSize and maxRecords when returnAll is true", async () => {
    const calls = mockFetch([
      { body: { records: [{ id: "rec1" }, { id: "rec2" }], offset: "itr123" } },
      { body: { records: [{ id: "rec3" }] } },
    ]);
    const result = await run({
      resource: "record",
      operation: "list",
      baseId: "app123",
      tableIdOrName: "Tasks",
      returnAll: true,
      limit: 5000,
      pageSize: 2,
      maxRecords: 3,
    });
    assert.deepEqual(result, {
      port: "out",
      data: { records: [{ id: "rec1" }, { id: "rec2" }, { id: "rec3" }] },
    });
    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[0]).searchParams.get("pageSize"), "2");
    assert.equal(urlOf(calls[1]).searchParams.get("pageSize"), "1");
    assert.equal(urlOf(calls[1]).searchParams.get("maxRecords"), null);
  });

  it("retries on 429 with Retry-After", async () => {
    const calls = mockFetch([
      {
        status: 429,
        body: { error: { type: "RATE_LIMIT_REACHED", message: "Rate limit" } },
        headers: { "retry-after": "0" },
      },
      { body: { id: "rec456", fields: {} } },
    ]);
    const data = await callAirtable(
      access,
      { method: "GET", path: "/app123/Tasks/rec456" },
      { signal, timeoutMs: 5_000, retries: 1 },
    );
    assert.deepEqual(data, { id: "rec456", fields: {} });
    assert.equal(calls.length, 2);
  });

  it("maps Airtable error shapes and status hints", async () => {
    mockFetch([
      {
        status: 403,
        body: {
          error: {
            type: "INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND",
            message: "Not found or no access",
          },
        },
      },
    ]);
    await assert.rejects(
      run({
        resource: "record",
        operation: "get",
        baseId: "app123",
        tableIdOrName: "Tasks",
        recordId: "rec456",
      }),
      /Not found or no access.*Airtable denied this action.*INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND/,
    );

    mockFetch([{ status: 422, body: { error: "LIST_RECORDS_ITERATOR_NOT_AVAILABLE" } }]);
    await assert.rejects(
      run({ resource: "record", operation: "list", baseId: "app123", tableIdOrName: "Tasks" }),
      /LIST_RECORDS_ITERATOR_NOT_AVAILABLE.*did not accept the request/,
    );
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([
      {
        status: 401,
        body: { error: { type: "AUTHENTICATION_REQUIRED", message: "Invalid token" } },
      },
    ]);
    await assert.rejects(
      callAirtable(access, { method: "GET", path: "/meta/whoami" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /airtable-secret-token/);
        assert.match(message, /did not accept the access token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run(
        {
          resource: "record",
          operation: "get",
          baseId: "app123",
          tableIdOrName: "Tasks",
          recordId: "rec456",
        },
        null,
      ),
      /needs an Airtable Personal Access Token credential/,
    );
  });
});

describe("airtable error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = airtableErrorOf("GET /meta/whoami", 403, {
      error: { type: "INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND", message: "No access" },
    });
    assert.match(error.message, /No access/);
    assert.match(error.message, /INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND/);
    assert.doesNotMatch(error.message, /airtable-secret-token/);
    assert.equal(error.status, 403);
    assert.equal(error.type, "INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND");
  });
});
