// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { buildUrl, SUPABASE_CREDENTIAL, supabaseAccess, supabaseErrorOf } from "./api";
import { supabaseConfig } from "./config";
import { supabaseCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const _options = { signal, timeoutMs: 5_000 };
const _access = { projectUrl: "https://project.supabase.co", apiKey: "sb-secret-key" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: SUPABASE_CREDENTIAL,
  data: { projectUrl: "https://project.supabase.co", apiKey: "sb-secret-key" },
};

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
  const definition = def("supabase.api");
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

describe("supabase config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      supabaseConfig.safeParse({ resource: "row", operation: "missing" }).success,
      false,
    );
    assert.equal(
      supabaseConfig.safeParse({ resource: "row", operation: "getMany", table: "users" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["supabase.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["supabase.apiKey"],
    );
  });
});

describe("supabase credential", () => {
  it("needs the right type and fields", () => {
    assert.throws(() => supabaseAccess(null), /needs a Supabase credential/);
    assert.throws(
      () => supabaseAccess({ type: SUPABASE_CREDENTIAL, data: { projectUrl: "", apiKey: "k" } }),
      /no "projectUrl"/,
    );
    assert.throws(
      () =>
        supabaseAccess({
          type: SUPABASE_CREDENTIAL,
          data: { projectUrl: "https://project.supabase.co", apiKey: " " },
        }),
      /no "apiKey"/,
    );
  });

  it("tests the credential against the REST root", async () => {
    const calls = mockFetch([{ body: { info: {} } }]);
    await supabaseCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/rest/v1/");
    assert.equal(headersOf(calls[0]).apikey, "sb-secret-key");
    assert.equal(headersOf(calls[0]).authorization, "Bearer sb-secret-key");
  });
});

describe("supabase requests", () => {
  it("builds getMany request", () => {
    const request = buildRequest(
      supabaseConfig.parse({
        resource: "row",
        operation: "getMany",
        table: "users",
        select: "id,name",
        filters: "status=eq.active",
        limit: 10,
        order: "created_at.desc",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      table: "users",
      query: { select: "id,name", limit: 10, order: "created_at.desc" },
      filter: "status=eq.active",
    });
  });

  it("builds create request", () => {
    const request = buildRequest(
      supabaseConfig.parse({
        resource: "row",
        operation: "create",
        table: "users",
        data: '{"name":"Ada"}',
      }),
    );
    assert.equal(request.method, "POST");
    assert.equal(request.table, "users");
    assert.deepEqual(request.body, { name: "Ada" });
    assert.equal(request.prefer, "return=representation");
  });

  it("builds update and delete requests", () => {
    const update = buildRequest(
      supabaseConfig.parse({
        resource: "row",
        operation: "update",
        table: "users",
        filters: "id=eq.1",
        data: '{"name":"Grace"}',
      }),
    );
    assert.equal(update.method, "PATCH");
    assert.equal(update.filter, "id=eq.1");
    assert.deepEqual(update.body, { name: "Grace" });

    const del = buildRequest(
      supabaseConfig.parse({
        resource: "row",
        operation: "delete",
        table: "users",
        filters: "id=eq.1",
      }),
    );
    assert.equal(del.method, "DELETE");
    assert.equal(del.filter, "id=eq.1");
  });

  it("requires a filter for update and delete", () => {
    for (const operation of ["update", "delete"]) {
      for (const filters of [undefined, "", "?", "&", "select=id", "order=id.asc&limit=1"]) {
        assert.throws(
          () =>
            buildRequest(
              supabaseConfig.parse({
                resource: "row",
                operation,
                table: "users",
                filters,
                data: '{"name":"Grace"}',
              }),
            ),
          /needs "filters"/,
        );
      }
    }
  });

  it("cuts a pasted REST endpoint, query, and hash from the project URL", () => {
    const access = (projectUrl: string) =>
      supabaseAccess({ type: SUPABASE_CREDENTIAL, data: { projectUrl, apiKey: "k" } }).projectUrl;
    assert.equal(access("https://p.supabase.co/rest/v1/"), "https://p.supabase.co");
    assert.equal(access("https://example.com/supabase/?a=1#b"), "https://example.com/supabase");
  });

  it("keeps a sub-path in the project URL", () => {
    assert.equal(
      buildUrl("https://example.com/supabase", "users", { select: "*" }),
      "https://example.com/supabase/rest/v1/users?select=*",
    );
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () =>
        buildRequest(
          supabaseConfig.parse({ resource: "row", operation: "create", table: "users" }),
        ),
      /needs "data"/,
    );
    assert.throws(
      () =>
        buildRequest(
          supabaseConfig.parse({
            resource: "row",
            operation: "create",
            table: "users",
            data: "{bad",
          }),
        ),
      /valid JSON/,
    );
  });
});

describe("supabase network calls", () => {
  it("sends auth headers and query", async () => {
    const calls = mockFetch([{ body: [{ id: 1, name: "Ada" }] }]);
    const result = await run({
      resource: "row",
      operation: "getMany",
      table: "users",
      select: "id,name",
      filters: "id=eq.1",
      limit: 5,
    });
    assert.equal(urlOf(calls[0]).origin, "https://project.supabase.co");
    assert.equal(urlOf(calls[0]).pathname, "/rest/v1/users");
    assert.equal(urlOf(calls[0]).searchParams.get("select"), "id,name");
    assert.equal(urlOf(calls[0]).searchParams.get("id"), "eq.1");
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "5");
    assert.equal(headersOf(calls[0]).apikey, "sb-secret-key");
    assert.equal(headersOf(calls[0]).authorization, "Bearer sb-secret-key");
    assert.deepEqual(result, { port: "out", data: [{ id: 1, name: "Ada" }] });
  });

  it("creates, updates, and deletes rows", async () => {
    const calls = mockFetch([
      { body: [{ id: 1, name: "Ada" }] },
      { body: [{ id: 1, name: "Grace" }] },
      { body: [{ id: 1 }] },
    ]);

    await run({ resource: "row", operation: "create", table: "users", data: '{"name":"Ada"}' });
    await run({
      resource: "row",
      operation: "update",
      table: "users",
      filters: "id=eq.1",
      data: '{"name":"Grace"}',
    });
    await run({ resource: "row", operation: "delete", table: "users", filters: "id=eq.1" });

    assert.equal(calls[0]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[0]), { name: "Ada" });
    assert.equal(headersOf(calls[0]).prefer, "return=representation");
    assert.equal(calls[1]?.init.method, "PATCH");
    assert.equal(urlOf(calls[1]).searchParams.get("id"), "eq.1");
    assert.equal(calls[2]?.init.method, "DELETE");
  });

  it("maps errors with hints", () => {
    const error = supabaseErrorOf("GET users", 401, { message: "JWT expired" });
    assert.match(error.message, /Supabase GET users failed \(401\)/);
    assert.match(error.message, /JWT expired/);
    assert.match(error.message, /did not accept the API key/);
  });

  it("throws on API error", async () => {
    mockFetch([{ status: 404, body: { message: "relation does not exist" } }]);
    await assert.rejects(
      run({ resource: "row", operation: "getMany", table: "missing" }),
      /Supabase GET missing failed \(404\).*relation does not exist/,
    );
  });
});
