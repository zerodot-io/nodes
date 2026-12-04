// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  buildUrl,
  callSyncthing,
  SYNCTHING_CREDENTIAL,
  syncthingAccess,
  syncthingErrorOf,
} from "./api";
import { syncthingConfig } from "./config";
import { syncthingCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "https://syncthing.example.com", apiKey: "st-secret-key" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: SYNCTHING_CREDENTIAL,
  data: { baseUrl: "https://syncthing.example.com", apiKey: "st-secret-key" },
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

const _bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("syncthing.api");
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

describe("syncthing config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      syncthingConfig.safeParse({ resource: "system", operation: "list" }).success,
      false,
    );
    assert.equal(
      syncthingConfig.safeParse({ resource: "folder", operation: "rescan" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["syncthing.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["syncthing.credential"],
    );
  });
});

describe("syncthing credential", () => {
  it("needs the right type, base URL, and API key", () => {
    assert.throws(() => syncthingAccess(null), /needs a Syncthing API key credential/);
    assert.throws(
      () =>
        syncthingAccess({
          type: SYNCTHING_CREDENTIAL,
          data: { baseUrl: "https://example.com", apiKey: " " },
        }),
      /no "apiKey"/,
    );
    assert.throws(
      () => syncthingAccess({ type: SYNCTHING_CREDENTIAL, data: { baseUrl: " ", apiKey: "k" } }),
      /no "baseUrl"/,
    );
  });

  it("tests the credential with system status", async () => {
    const calls = mockFetch([{ body: { myID: "ABC" } }]);
    await syncthingCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/rest/system/status");
    assert.equal(headersOf(calls[0])["x-api-key"], "st-secret-key");
  });

  it("fails the test with the Syncthing message", async () => {
    mockFetch([{ status: 401, body: { error: "Unauthorized" } }]);
    await assert.rejects(
      Promise.resolve(syncthingCredential.test?.(credential as never)),
      /Unauthorized.*did not accept the API key/,
    );
  });
});

describe("syncthing requests", () => {
  it("gets system status", () => {
    const request = buildRequest(
      syncthingConfig.parse({ resource: "system", operation: "status" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/rest/system/status" });
  });

  it("lists folders", () => {
    const request = buildRequest(syncthingConfig.parse({ resource: "folder", operation: "list" }));
    assert.deepEqual(request, { method: "GET", path: "/rest/config/folders" });
  });

  it("gets a folder", () => {
    const request = buildRequest(
      syncthingConfig.parse({ resource: "folder", operation: "get", folderId: "default" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/rest/config/folders/default" });
  });

  it("rescans a folder", () => {
    const request = buildRequest(
      syncthingConfig.parse({ resource: "folder", operation: "rescan", folderId: "default" }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/rest/db/scan",
      query: { folder: "default" },
    });
  });

  it("lists devices", () => {
    const request = buildRequest(syncthingConfig.parse({ resource: "device", operation: "list" }));
    assert.deepEqual(request, { method: "GET", path: "/rest/config/devices" });
  });

  it("gets a device", () => {
    const request = buildRequest(
      syncthingConfig.parse({
        resource: "device",
        operation: "get",
        deviceId: "ABC123-DEF456",
      }),
    );
    assert.deepEqual(request, { method: "GET", path: "/rest/config/devices/ABC123-DEF456" });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      syncthingConfig.parse({ resource: "folder", operation: "get", folderId: "a/b" }),
    );
    assert.equal(request.path, "/rest/config/folders/a%2Fb");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(syncthingConfig.parse({ resource: "folder", operation: "get" })),
      /needs "folderId"/,
    );
    assert.throws(
      () => buildRequest(syncthingConfig.parse({ resource: "folder", operation: "rescan" })),
      /needs "folderId"/,
    );
    assert.throws(
      () => buildRequest(syncthingConfig.parse({ resource: "device", operation: "get" })),
      /needs "deviceId"/,
    );
  });
});

describe("syncthing network calls", () => {
  it("sends X-API-Key and builds the URL", async () => {
    const calls = mockFetch([{ body: { myID: "ABC" } }]);
    const result = await run({ resource: "system", operation: "status" });

    assert.equal(calls[0]?.url, "https://syncthing.example.com/rest/system/status");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0])["x-api-key"], "st-secret-key");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(result, { port: "out", data: { myID: "ABC" } });
  });

  it("runs folder and device operations", async () => {
    const calls = mockFetch([
      { body: [{ id: "default" }] },
      { body: { id: "default" } },
      { status: 204 },
      { body: [{ deviceID: "ABC" }] },
      { body: { deviceID: "ABC" } },
    ]);

    assert.deepEqual(await run({ resource: "folder", operation: "list" }), {
      port: "out",
      data: { value: [{ id: "default" }] },
    });
    assert.deepEqual(await run({ resource: "folder", operation: "get", folderId: "default" }), {
      port: "out",
      data: { id: "default" },
    });
    assert.deepEqual(await run({ resource: "folder", operation: "rescan", folderId: "default" }), {
      port: "out",
      data: { success: true },
    });
    assert.deepEqual(await run({ resource: "device", operation: "list" }), {
      port: "out",
      data: { value: [{ deviceID: "ABC" }] },
    });
    assert.deepEqual(await run({ resource: "device", operation: "get", deviceId: "ABC" }), {
      port: "out",
      data: { deviceID: "ABC" },
    });

    assert.equal(urlOf(calls[0]).pathname, "/rest/config/folders");
    assert.equal(urlOf(calls[1]).pathname, "/rest/config/folders/default");
    assert.equal(urlOf(calls[2]).pathname, "/rest/db/scan");
    assert.equal(urlOf(calls[2]).searchParams.get("folder"), "default");
    assert.equal(calls[2]?.init.method, "POST");
    assert.equal(urlOf(calls[3]).pathname, "/rest/config/devices");
    assert.equal(urlOf(calls[4]).pathname, "/rest/config/devices/ABC");
  });

  it("maps Syncthing error shapes and status hints", async () => {
    mockFetch([{ status: 401, body: { error: "Unauthorized" } }]);
    await assert.rejects(
      run({ resource: "system", operation: "status" }),
      /Unauthorized.*did not accept the API key/,
    );

    mockFetch([{ status: 404, body: { error: "Folder not found" } }]);
    await assert.rejects(
      run({ resource: "folder", operation: "get", folderId: "missing" }),
      /Folder not found.*could not find the requested resource/,
    );

    mockFetch([{ status: 429, body: { error: "Too many requests" } }]);
    await assert.rejects(run({ resource: "system", operation: "status" }), /rate limit reached/i);
  });

  it("never leaks the API key in errors", async () => {
    mockFetch([{ status: 401, body: { error: "Unauthorized" } }]);
    await assert.rejects(
      callSyncthing(access, { method: "GET", path: "/rest/system/status" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /st-secret-key/);
        assert.match(message, /did not accept the API key/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "system", operation: "status" }, null),
      /needs a Syncthing API key credential/,
    );
  });
});

describe("syncthing error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = syncthingErrorOf("GET /rest/system/status", 403, { error: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /st-secret-key/);
    assert.equal(error.status, 403);
  });
});

describe("syncthing URLs", () => {
  it("keeps a sub-path in the base URL", () => {
    assert.equal(
      buildUrl("https://host.example.com/syncthing", "/rest/system/status"),
      "https://host.example.com/syncthing/rest/system/status",
    );
    assert.equal(
      buildUrl("https://host.example.com/syncthing/", "/rest/system/status"),
      "https://host.example.com/syncthing/rest/system/status",
    );
  });
});

describe("syncthing pasted addresses", () => {
  it("removes the GUI fragment and a final /rest", () => {
    const base = (baseUrl: string) =>
      syncthingAccess({ type: SYNCTHING_CREDENTIAL, data: { baseUrl, apiKey: "k" } }).baseUrl;
    assert.equal(base("http://localhost:8384/#"), "http://localhost:8384");
    assert.equal(base("https://host/syncthing/rest/"), "https://host/syncthing");
  });
});
