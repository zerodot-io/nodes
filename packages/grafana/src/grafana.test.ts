// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callGrafana, GRAFANA_CREDENTIAL, grafanaAccess, grafanaErrorOf } from "./api";
import { grafanaConfig } from "./config";
import { grafanaCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = {
  baseUrl: "https://grafana.example.com",
  apiToken: "glsa-secret-token",
};
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: GRAFANA_CREDENTIAL,
  data: { baseUrl: "https://grafana.example.com", apiToken: "glsa-secret-token" },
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
  const definition = def("grafana.api");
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

describe("grafana config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      grafanaConfig.safeParse({ resource: "dashboard", operation: "list" }).success,
      false,
    );
    assert.equal(
      grafanaConfig.safeParse({ resource: "dashboard", operation: "search" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["grafana.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["grafana.api"],
    );
  });
});

describe("grafana credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => grafanaAccess(null), /needs a Grafana credential/);
    assert.throws(
      () => grafanaAccess({ type: GRAFANA_CREDENTIAL, data: { baseUrl: " ", apiToken: "x" } }),
      /no "baseUrl"/,
    );
    assert.throws(
      () =>
        grafanaAccess({
          type: GRAFANA_CREDENTIAL,
          data: { baseUrl: "https://grafana.example.com", apiToken: " " },
        }),
      /no "apiToken"/,
    );
  });

  it("reads optional orgId", () => {
    assert.deepEqual(
      grafanaAccess({
        type: GRAFANA_CREDENTIAL,
        data: { baseUrl: "https://grafana.example.com/", apiToken: "t", orgId: " 2 " },
      }),
      { baseUrl: "https://grafana.example.com", apiToken: "t", orgId: "2" },
    );
  });

  it("tests the token with the current user endpoint", async () => {
    const calls = mockFetch([{ body: { id: 1, login: "admin" } }]);
    await grafanaCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/user");
    assert.equal(headersOf(calls[0]).authorization, "Bearer glsa-secret-token");
  });

  it("fails the test with the Grafana message", async () => {
    mockFetch([{ status: 401, body: { message: "invalid API key" } }]);
    await assert.rejects(
      Promise.resolve(grafanaCredential.test?.(credential as never)),
      /invalid API key.*did not accept the API token/,
    );
  });
});

describe("grafana requests", () => {
  it("builds dashboard requests", () => {
    assert.deepEqual(
      buildRequest(
        grafanaConfig.parse({ resource: "dashboard", operation: "getByUid", uid: "abc" }),
      ),
      { method: "GET", path: "/api/dashboards/uid/abc" },
    );
    assert.deepEqual(
      buildRequest(grafanaConfig.parse({ resource: "dashboard", operation: "delete", uid: "abc" })),
      { method: "DELETE", path: "/api/dashboards/uid/abc" },
    );
    assert.deepEqual(
      buildRequest(
        grafanaConfig.parse({
          resource: "dashboard",
          operation: "search",
          query: "cpu",
          folderUIDs: "f1,f2",
          limit: 10,
          page: 2,
        }),
      ),
      {
        method: "GET",
        path: "/api/search",
        query: { type: "dash-db", query: "cpu", folderUIDs: "f1,f2", limit: 10, page: 2 },
      },
    );
    assert.deepEqual(
      buildRequest(
        grafanaConfig.parse({
          resource: "dashboard",
          operation: "createOrUpdate",
          dashboard: { uid: "abc", title: "CPU" },
          folderUid: "folder1",
          overwrite: true,
          message: "update",
        }),
      ),
      {
        method: "POST",
        path: "/api/dashboards/db",
        body: {
          dashboard: { uid: "abc", title: "CPU" },
          overwrite: true,
          folderUid: "folder1",
          message: "update",
        },
      },
    );
  });

  it("builds folder requests", () => {
    assert.deepEqual(
      buildRequest(
        grafanaConfig.parse({ resource: "folder", operation: "list", limit: 5, page: 1 }),
      ),
      { method: "GET", path: "/api/folders", query: { limit: 5, page: 1 } },
    );
    assert.deepEqual(
      buildRequest(grafanaConfig.parse({ resource: "folder", operation: "getByUid", uid: "fld" })),
      { method: "GET", path: "/api/folders/fld" },
    );
    assert.deepEqual(
      buildRequest(
        grafanaConfig.parse({
          resource: "folder",
          operation: "create",
          title: "Team",
          folderUidForCreate: "team-uid",
        }),
      ),
      { method: "POST", path: "/api/folders", body: { title: "Team", uid: "team-uid" } },
    );
    assert.deepEqual(
      buildRequest(
        grafanaConfig.parse({
          resource: "folder",
          operation: "update",
          uid: "fld",
          title: "New Team",
          version: 3,
        }),
      ),
      { method: "PUT", path: "/api/folders/fld", body: { title: "New Team", version: 3 } },
    );
    assert.deepEqual(
      buildRequest(grafanaConfig.parse({ resource: "folder", operation: "delete", uid: "fld" })),
      { method: "DELETE", path: "/api/folders/fld" },
    );
  });

  it("builds datasource requests", () => {
    assert.deepEqual(
      buildRequest(grafanaConfig.parse({ resource: "datasource", operation: "list" })),
      {
        method: "GET",
        path: "/api/datasources",
      },
    );
    assert.deepEqual(
      buildRequest(
        grafanaConfig.parse({ resource: "datasource", operation: "getByUid", uid: "ds1" }),
      ),
      { method: "GET", path: "/api/datasources/uid/ds1" },
    );
    const ds = { name: "Prometheus", type: "prometheus", url: "http://prom:9090" };
    assert.deepEqual(
      buildRequest(
        grafanaConfig.parse({ resource: "datasource", operation: "create", datasource: ds }),
      ),
      { method: "POST", path: "/api/datasources", body: ds },
    );
    assert.deepEqual(
      buildRequest(
        grafanaConfig.parse({
          resource: "datasource",
          operation: "update",
          uid: "ds1",
          datasource: ds,
        }),
      ),
      { method: "PUT", path: "/api/datasources/uid/ds1", body: ds },
    );
    assert.deepEqual(
      buildRequest(
        grafanaConfig.parse({ resource: "datasource", operation: "delete", uid: "ds1" }),
      ),
      { method: "DELETE", path: "/api/datasources/uid/ds1" },
    );
  });

  it("builds annotation requests", () => {
    assert.deepEqual(
      buildRequest(
        grafanaConfig.parse({
          resource: "annotation",
          operation: "list",
          from: 1,
          to: 2,
          dashboardUID: "dash1",
          limit: 100,
          tags: "deploy, prod",
        }),
      ),
      {
        method: "GET",
        path: "/api/annotations",
        query: { from: 1, to: 2, dashboardUID: "dash1", limit: 100, tags: ["deploy", "prod"] },
      },
    );
    assert.deepEqual(
      buildRequest(
        grafanaConfig.parse({
          resource: "annotation",
          operation: "create",
          dashboardUID: "dash1",
          panelId: 3,
          time: 1000,
          timeEnd: 2000,
          tags: "deploy,prod",
          text: "Deployed",
        }),
      ),
      {
        method: "POST",
        path: "/api/annotations",
        body: {
          time: 1000,
          text: "Deployed",
          dashboardUID: "dash1",
          panelId: 3,
          timeEnd: 2000,
          tags: ["deploy", "prod"],
        },
      },
    );
    assert.deepEqual(
      buildRequest(
        grafanaConfig.parse({ resource: "annotation", operation: "delete", annotationId: 42 }),
      ),
      { method: "DELETE", path: "/api/annotations/42" },
    );
  });

  it("encodes path params", () => {
    const request = buildRequest(
      grafanaConfig.parse({ resource: "dashboard", operation: "getByUid", uid: "a/b c" }),
    );
    assert.equal(request.path, "/api/dashboards/uid/a%2Fb%20c");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(grafanaConfig.parse({ resource: "dashboard", operation: "getByUid" })),
      /needs "uid"|needs a UID/,
    );
    assert.throws(
      () => buildRequest(grafanaConfig.parse({ resource: "folder", operation: "create" })),
      /needs "title"|needs a title/,
    );
    assert.throws(
      () =>
        buildRequest(grafanaConfig.parse({ resource: "annotation", operation: "create", time: 1 })),
      /needs "text"|needs text/,
    );
  });
});

describe("grafana network calls", () => {
  it("sends bearer auth and optional org header", async () => {
    const calls = mockFetch([{ body: { id: 1, login: "admin" } }]);
    const cred: Cred = {
      type: GRAFANA_CREDENTIAL,
      data: { baseUrl: "https://grafana.example.com", apiToken: "glsa-secret-token", orgId: "2" },
    };
    await run({ resource: "datasource", operation: "list" }, cred);
    assert.equal(headersOf(calls[0]).authorization, "Bearer glsa-secret-token");
    assert.equal(headersOf(calls[0])["x-grafana-org-id"], "2");
    assert.equal(headersOf(calls[0]).accept, "application/json");
  });

  it("runs dashboard operations", async () => {
    const calls = mockFetch([
      { body: { dashboard: { uid: "abc" } } },
      { body: { message: "Dashboard deleted" } },
      { body: [{ uid: "abc" }] },
      { body: { uid: "abc", status: "success" } },
    ]);

    assert.deepEqual(await run({ resource: "dashboard", operation: "getByUid", uid: "abc" }), {
      port: "out",
      data: { dashboard: { uid: "abc" } },
    });
    assert.deepEqual(await run({ resource: "dashboard", operation: "delete", uid: "abc" }), {
      port: "out",
      data: { message: "Dashboard deleted" },
    });
    assert.deepEqual(await run({ resource: "dashboard", operation: "search", query: "cpu" }), {
      port: "out",
      data: [{ uid: "abc" }],
    });
    assert.deepEqual(
      await run({
        resource: "dashboard",
        operation: "createOrUpdate",
        dashboard: { title: "CPU", uid: "abc" },
        overwrite: true,
      }),
      { port: "out", data: { uid: "abc", status: "success" } },
    );

    assert.equal(urlOf(calls[0]).pathname, "/api/dashboards/uid/abc");
    assert.equal(calls[1]?.init.method, "DELETE");
    assert.equal(urlOf(calls[2]).searchParams.get("type"), "dash-db");
    assert.equal(urlOf(calls[2]).searchParams.get("query"), "cpu");
    assert.equal(calls[3]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[3]), {
      dashboard: { title: "CPU", uid: "abc" },
      overwrite: true,
    });
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "dashboard", operation: "delete", uid: "abc" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Grafana error messages and status hints", async () => {
    mockFetch([{ status: 401, body: { message: "invalid API key" } }]);
    await assert.rejects(
      run({ resource: "dashboard", operation: "getByUid", uid: "abc" }),
      /invalid API key.*did not accept the API token/,
    );

    mockFetch([{ status: 404, body: { message: "Dashboard not found" } }]);
    await assert.rejects(
      run({ resource: "dashboard", operation: "getByUid", uid: "missing" }),
      /Dashboard not found.*Check the UID or ID/,
    );
  });

  it("never leaks the API token in errors", async () => {
    mockFetch([{ status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(
      callGrafana(access, { method: "GET", path: "/api/user" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /glsa-secret-token/);
        assert.match(message, /did not accept the API token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "datasource", operation: "list" }, null),
      /needs a Grafana credential/,
    );
  });
});

describe("grafana error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = grafanaErrorOf("GET /api/user", 403, { message: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /glsa-secret-token/);
    assert.equal(error.status, 403);
  });
});
