// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  callPipedrive,
  PIPEDRIVE_CREDENTIAL,
  pipedriveAccess,
  pipedriveBaseUrl,
  pipedriveErrorOf,
} from "./api";
import { pipedriveConfig } from "./config";
import { pipedriveCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { apiToken: "pipedrive-secret-token", baseUrl: "https://api.pipedrive.com" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: PIPEDRIVE_CREDENTIAL,
  data: { apiToken: "pipedrive-secret-token", companyDomain: "acme" },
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
  const definition = def("pipedrive.api");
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

describe("pipedrive config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      pipedriveConfig.safeParse({ resource: "deal", operation: "unknown" }).success,
      false,
    );
    assert.equal(
      pipedriveConfig.safeParse({ resource: "activity", operation: "search" }).success,
      false,
    );
    assert.equal(
      pipedriveConfig.safeParse({ resource: "deal", operation: "search", term: "acme" }).success,
      true,
    );
  });

  it("requires fields for create operations", () => {
    assert.equal(
      pipedriveConfig.safeParse({ resource: "deal", operation: "create" }).success,
      false,
    );
    assert.equal(
      pipedriveConfig.safeParse({ resource: "person", operation: "create", name: "Ada" }).success,
      true,
    );
    assert.equal(
      pipedriveConfig.safeParse({
        resource: "note",
        operation: "create",
        content: "Hello",
      }).success,
      false,
    );
    assert.equal(
      pipedriveConfig.safeParse({
        resource: "lead",
        operation: "create",
        title: "Lead",
        personId: 1,
      }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["pipedrive.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["pipedrive.apiToken"],
    );
  });
});

describe("pipedrive credential", () => {
  it("normalizes company domain to base URL", () => {
    assert.equal(pipedriveBaseUrl(undefined), "https://api.pipedrive.com");
    assert.equal(pipedriveBaseUrl("acme"), "https://acme.pipedrive.com");
    assert.equal(pipedriveBaseUrl("acme.pipedrive.com"), "https://acme.pipedrive.com");
    assert.equal(pipedriveBaseUrl("https://acme.pipedrive.com/"), "https://acme.pipedrive.com");
  });

  it("needs the right type and a token", () => {
    assert.throws(() => pipedriveAccess(null), /needs a Pipedrive API token credential/);
    assert.throws(
      () => pipedriveAccess({ type: PIPEDRIVE_CREDENTIAL, data: { apiToken: " " } }),
      /no "apiToken"/,
    );
  });

  it("tests the token with the users endpoint", async () => {
    const calls = mockFetch([{ body: { success: true, data: { id: 1 } } }]);
    await pipedriveCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/v1/users/me");
    assert.equal(headersOf(calls[0])["x-api-token"], "pipedrive-secret-token");
    assert.match(urlOf(calls[0]).origin, /acme\.pipedrive\.com/);
  });
});

describe("pipedrive requests", () => {
  it("creates a deal", () => {
    const request = buildRequest(
      pipedriveConfig.parse({
        resource: "deal",
        operation: "create",
        title: "New deal",
        value: 1000,
        currency: "USD",
        personId: 7,
        orgId: 3,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/v2/deals",
      body: {
        title: "New deal",
        value: 1000,
        currency: "USD",
        person_id: 7,
        org_id: 3,
      },
    });
  });

  it("searches deals", () => {
    const request = buildRequest(
      pipedriveConfig.parse({
        resource: "deal",
        operation: "search",
        term: "acme",
        limit: 20,
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/v2/deals/search",
      query: { term: "acme", limit: 20 },
    });
  });

  it("shows the limit for search and rejects a search limit above 100", () => {
    const shape = pipedriveConfig.shape as unknown as Record<string, { meta(): unknown }>;
    const meta = shape.limit?.meta() as { showWhen?: unknown } | undefined;
    assert.match(JSON.stringify(meta?.showWhen), /"operation":\["search"\]/);
    assert.throws(
      () =>
        buildRequest(
          pipedriveConfig.parse({
            resource: "deal",
            operation: "search",
            term: "acme",
            limit: 101,
          }),
        ),
      /allows "limit" up to 100/,
    );
  });

  it("requires title, name, subject and content only when creating", () => {
    const shape = pipedriveConfig.shape as unknown as Record<string, { meta(): unknown }>;
    for (const key of ["title", "name", "subject", "content"]) {
      const meta = shape[key]?.meta() as
        | { requiredWhenShown?: boolean; requiredWhen?: unknown }
        | undefined;
      assert.equal(meta?.requiredWhenShown, undefined, key);
      assert.match(JSON.stringify(meta?.requiredWhen), /"operation":\["create"\]/, key);
    }
  });

  it("creates and updates notes with v1 endpoints", () => {
    const create = buildRequest(
      pipedriveConfig.parse({
        resource: "note",
        operation: "create",
        content: "Follow up",
        dealId: 42,
        pinnedToDealFlag: true,
      }),
    );
    assert.deepEqual(create, {
      method: "POST",
      path: "/api/v1/notes",
      body: {
        content: "Follow up",
        deal_id: 42,
        pinned_to_deal_flag: 1,
      },
    });

    const update = buildRequest(
      pipedriveConfig.parse({
        resource: "note",
        operation: "update",
        id: 9,
        content: "Updated",
      }),
    );
    assert.deepEqual(update, {
      method: "PUT",
      path: "/api/v1/notes/9",
      body: { content: "Updated" },
    });
  });

  it("handles lead UUID IDs", () => {
    const request = buildRequest(
      pipedriveConfig.parse({
        resource: "lead",
        operation: "get",
        id: "adf21080-0e10-11eb-879b-05d71fb426ec",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/v1/leads/adf21080-0e10-11eb-879b-05d71fb426ec",
    });
  });
});

describe("pipedrive network calls", () => {
  it("sends x-api-token auth and JSON body", async () => {
    const calls = mockFetch([{ body: { success: true, data: { id: 1, title: "Deal" } } }]);
    const result = await run({
      resource: "deal",
      operation: "create",
      title: "Deal",
    });

    assert.equal(calls[0]?.url, "https://acme.pipedrive.com/api/v2/deals");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0])["x-api-token"], "pipedrive-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { title: "Deal" });
    assert.deepEqual(result, {
      port: "out",
      data: { success: true, data: { id: 1, title: "Deal" } },
    });
  });

  it("handles v2 cursor pagination for returnAll", async () => {
    const calls = mockFetch([
      {
        body: {
          success: true,
          data: [{ id: 1 }, { id: 2 }],
          additional_data: { next_cursor: "c2" },
        },
      },
      {
        body: {
          success: true,
          data: [{ id: 3 }],
          additional_data: { next_cursor: null },
        },
      },
    ]);

    const result = await run({
      resource: "deal",
      operation: "getMany",
      returnAll: true,
    });

    assert.deepEqual(result, { port: "out", data: [{ id: 1 }, { id: 2 }, { id: 3 }] });
    assert.equal(urlOf(calls[0]).pathname, "/api/v2/deals");
    assert.equal(urlOf(calls[1]).searchParams.get("cursor"), "c2");
  });

  it("handles v1 offset pagination for returnAll", async () => {
    const calls = mockFetch([
      {
        body: {
          success: true,
          data: [{ id: 1 }],
          additional_data: {
            pagination: { more_items_in_collection: true, next_start: 50 },
          },
        },
      },
      {
        body: {
          success: true,
          data: [{ id: 2 }],
          additional_data: {
            pagination: { more_items_in_collection: false, next_start: 100 },
          },
        },
      },
    ]);

    const result = await run({
      resource: "note",
      operation: "getMany",
      returnAll: true,
    });

    assert.deepEqual(result, { port: "out", data: [{ id: 1 }, { id: 2 }] });
    assert.equal(urlOf(calls[0]).pathname, "/api/v1/notes");
    assert.equal(urlOf(calls[1]).searchParams.get("start"), "50");
  });

  it("retries 429 responses with backoff", async () => {
    const calls = mockFetch([
      {
        status: 429,
        body: { success: false, error: "Too many requests" },
        headers: { "retry-after": "0" },
      },
      { body: { success: true, data: { id: 1 } } },
    ]);

    const data = await callPipedrive(access, { method: "GET", path: "/api/v1/users/me" }, options);
    assert.deepEqual(data, { success: true, data: { id: 1 } });
    assert.equal(calls.length, 2);
  });

  it("maps Pipedrive error shapes and never leaks token", async () => {
    mockFetch([{ status: 401, body: { success: false, error: "unauthorized" } }]);
    await assert.rejects(
      callPipedrive(access, { method: "GET", path: "/api/v1/users/me" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /pipedrive-secret-token/);
        assert.match(message, /did not accept the API token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "deal", operation: "get", id: 1 }, null),
      /needs a Pipedrive API token credential/,
    );
  });
});

describe("pipedrive error helper", () => {
  it("formats errors defensively", () => {
    const error = pipedriveErrorOf("GET /api/v1/users/me", 400, {
      success: false,
      error: { message: "Bad request" },
    });
    assert.match(error.message, /Bad request/);
    assert.equal(error.status, 400);
  });
});
