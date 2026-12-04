// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  callTechnitiumDns,
  TECHNITIUM_DNS_CREDENTIAL,
  technitiumDnsAccess,
  technitiumDnsErrorOf,
} from "./api";
import { technitiumDnsConfig } from "./config";
import { technitiumDnsCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { serverUrl: "http://dns.local:5380", apiToken: "secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: TECHNITIUM_DNS_CREDENTIAL,
  data: { serverUrl: "http://dns.local:5380", apiToken: "secret-token" },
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
    const answer = answers[calls.length - 1] ?? { body: { status: "ok", response: {} } };
    const body =
      answer.text ?? (answer.status === 204 ? "" : JSON.stringify(answer.body ?? { status: "ok" }));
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
  const definition = def("technitium_dns.api");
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

describe("technitium dns config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      technitiumDnsConfig.safeParse({ resource: "zone", operation: "add" }).success,
      false,
    );
    assert.equal(
      technitiumDnsConfig.safeParse({ resource: "zone", operation: "getAll" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["technitium_dns.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["technitium_dns.apiToken"],
    );
  });
});

describe("technitium dns credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => technitiumDnsAccess(null), /needs a Technitium DNS API token credential/);
    assert.throws(
      () =>
        technitiumDnsAccess({
          type: TECHNITIUM_DNS_CREDENTIAL,
          data: { serverUrl: " ", apiToken: "token" },
        }),
      /no "serverUrl"/,
    );
    assert.throws(
      () =>
        technitiumDnsAccess({
          type: TECHNITIUM_DNS_CREDENTIAL,
          data: { serverUrl: "http://dns.local", apiToken: " " },
        }),
      /no "apiToken"/,
    );
  });

  it("tests the token with the session endpoint", async () => {
    const calls = mockFetch([{ body: { status: "ok", response: { username: "admin" } } }]);
    await technitiumDnsCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/user/session/get");
    assert.equal(headersOf(calls[0]).authorization, "Bearer secret-token");
  });

  it("fails the test with the Technitium message", async () => {
    mockFetch([{ body: { status: "invalid-token", errorMessage: "Invalid token" } }]);
    await assert.rejects(
      Promise.resolve(technitiumDnsCredential.test?.(credential as never)),
      /Invalid token.*did not accept the API token/,
    );
  });
});

describe("technitium dns requests", () => {
  it("lists zones", () => {
    const request = buildRequest(
      technitiumDnsConfig.parse({ resource: "zone", operation: "getAll" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/zones/list" });
  });

  it("creates a zone", () => {
    const request = buildRequest(
      technitiumDnsConfig.parse({
        resource: "zone",
        operation: "create",
        zone: "example.com",
        zoneType: "Primary",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/zones/create",
      query: { zone: "example.com", type: "Primary" },
    });
  });

  it("gets zone options", () => {
    const request = buildRequest(
      technitiumDnsConfig.parse({
        resource: "zone",
        operation: "getOptions",
        zone: "example.com",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/zones/options/get",
      query: {
        zone: "example.com",
        includeAvailableTsigKeyNames: true,
        includeAvailableCatalogZoneNames: true,
      },
    });
  });

  it("deletes a zone", () => {
    const request = buildRequest(
      technitiumDnsConfig.parse({
        resource: "zone",
        operation: "delete",
        zone: "example.com",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/zones/delete",
      query: { zone: "example.com" },
    });
  });

  it("adds an A record", () => {
    const request = buildRequest(
      technitiumDnsConfig.parse({
        resource: "record",
        operation: "add",
        domain: "www.example.com",
        recordZone: "example.com",
        recordType: "A",
        ipAddress: "1.2.3.4",
        ttl: 3600,
        overwrite: true,
        comments: "web",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/zones/records/add",
      query: {
        domain: "www.example.com",
        type: "A",
        overwrite: true,
        zone: "example.com",
        ttl: 3600,
        comments: "web",
        ipAddress: "1.2.3.4",
      },
    });
  });

  it("gets records", () => {
    const request = buildRequest(
      technitiumDnsConfig.parse({
        resource: "record",
        operation: "getMany",
        domain: "example.com",
        recordZone: "example.com",
        listZone: true,
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/zones/records/get",
      query: {
        domain: "example.com",
        listZone: true,
        zone: "example.com",
      },
    });
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(technitiumDnsConfig.parse({ resource: "zone", operation: "delete" })),
      /needs a zone name|needs "zone"/,
    );
    assert.throws(
      () => buildRequest(technitiumDnsConfig.parse({ resource: "record", operation: "getMany" })),
      /needs a domain|needs "domain"/,
    );
    assert.throws(
      () =>
        buildRequest(
          technitiumDnsConfig.parse({
            resource: "record",
            operation: "add",
            domain: "example.com",
            recordType: "A",
          }),
        ),
      /needs an IP address/,
    );
  });
});

describe("technitium dns network calls", () => {
  it("sends auth header and returns response", async () => {
    const calls = mockFetch([
      {
        body: {
          status: "ok",
          response: { zones: [{ name: "example.com", type: "Primary" }] },
        },
      },
    ]);
    const result = await run({ resource: "zone", operation: "getAll" });

    assert.equal(calls[0]?.url, "http://dns.local:5380/api/zones/list");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0]).authorization, "Bearer secret-token");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(result, {
      port: "out",
      data: { status: "ok", response: { zones: [{ name: "example.com", type: "Primary" }] } },
    });
  });

  it("runs zone and record operations", async () => {
    const calls = mockFetch([
      { body: { status: "ok", response: { domain: "example.com" } } },
      { body: { status: "ok", response: { name: "example.com", type: "Primary" } } },
      { body: { status: "ok" } },
      { body: { status: "ok", response: { addedRecord: { name: "www.example.com" } } } },
      { body: { status: "ok", response: { records: [{ name: "www.example.com", type: "A" }] } } },
    ]);

    assert.deepEqual(
      await run({
        resource: "zone",
        operation: "create",
        zone: "example.com",
        zoneType: "Primary",
      }),
      { port: "out", data: { status: "ok", response: { domain: "example.com" } } },
    );
    assert.deepEqual(
      await run({ resource: "zone", operation: "getOptions", zone: "example.com" }),
      { port: "out", data: { status: "ok", response: { name: "example.com", type: "Primary" } } },
    );
    assert.deepEqual(await run({ resource: "zone", operation: "delete", zone: "example.com" }), {
      port: "out",
      data: { status: "ok" },
    });
    assert.deepEqual(
      await run({
        resource: "record",
        operation: "add",
        domain: "www.example.com",
        recordZone: "example.com",
        recordType: "A",
        ipAddress: "1.2.3.4",
      }),
      {
        port: "out",
        data: { status: "ok", response: { addedRecord: { name: "www.example.com" } } },
      },
    );
    assert.deepEqual(
      await run({
        resource: "record",
        operation: "getMany",
        domain: "example.com",
        recordZone: "example.com",
        listZone: true,
      }),
      {
        port: "out",
        data: { status: "ok", response: { records: [{ name: "www.example.com", type: "A" }] } },
      },
    );

    assert.equal(urlOf(calls[0]).pathname, "/api/zones/create");
    assert.equal(urlOf(calls[0]).searchParams.get("zone"), "example.com");
    assert.equal(urlOf(calls[1]).pathname, "/api/zones/options/get");
    assert.equal(urlOf(calls[2]).pathname, "/api/zones/delete");
    assert.equal(urlOf(calls[3]).pathname, "/api/zones/records/add");
    assert.equal(urlOf(calls[3]).searchParams.get("ipAddress"), "1.2.3.4");
    assert.equal(urlOf(calls[4]).pathname, "/api/zones/records/get");
    assert.equal(urlOf(calls[4]).searchParams.get("listZone"), "true");
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "zone", operation: "delete", zone: "example.com" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Technitium error status and invalid token", async () => {
    mockFetch([{ body: { status: "error", errorMessage: "Zone does not exist" } }]);
    await assert.rejects(
      run({ resource: "zone", operation: "delete", zone: "missing.example.com" }),
      /Zone does not exist/,
    );

    mockFetch([{ body: { status: "invalid-token" } }]);
    await assert.rejects(
      run({ resource: "zone", operation: "getAll" }),
      /did not accept the API token/,
    );
  });

  it("maps HTTP error status hints", async () => {
    mockFetch([{ status: 403, body: { status: "error", errorMessage: "Access denied" } }]);
    await assert.rejects(
      run({ resource: "zone", operation: "getAll" }),
      /Access denied.*may lack access/,
    );
  });

  it("never leaks the API token in errors", async () => {
    mockFetch([{ status: 401, body: { status: "error", errorMessage: "Unauthorized" } }]);
    await assert.rejects(
      callTechnitiumDns(access, { method: "GET", path: "/api/user/session/get" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /secret-token/);
        assert.match(message, /did not accept the API token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "zone", operation: "getAll" }, null),
      /needs a Technitium DNS API token credential/,
    );
  });
});

describe("technitium dns error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = technitiumDnsErrorOf("GET /api/zones/list", 403, {
      status: "error",
      errorMessage: "Forbidden",
    });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /secret-token/);
    assert.equal(error.status, 403);
  });

  it("does not use the status ok as the error detail", () => {
    const error = technitiumDnsErrorOf("GET /api/zones/list", 500, { status: "ok" });
    assert.equal(error.message, "Technitium DNS GET /api/zones/list failed (500)");
  });
});
