// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callTailscale, TAILSCALE_CREDENTIAL, tailscaleAccess, tailscaleErrorOf } from "./api";
import { tailscaleConfig } from "./config";
import { tailscaleCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { apiKey: "tskey-api-secret", tailnet: "example.com" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: TAILSCALE_CREDENTIAL,
  data: { apiKey: "tskey-api-secret", tailnet: "example.com" },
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
  const definition = def("tailscale.api");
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

describe("tailscale config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      tailscaleConfig.safeParse({ resource: "device", operation: "getNameservers" }).success,
      false,
    );
    assert.equal(
      tailscaleConfig.safeParse({ resource: "dns", operation: "getNameservers" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["tailscale.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["tailscale.apiKey"],
    );
  });
});

describe("tailscale credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => tailscaleAccess(null), /needs a Tailscale API key credential/);
    assert.throws(
      () => tailscaleAccess({ type: TAILSCALE_CREDENTIAL, data: { apiKey: " ", tailnet: "-" } }),
      /no "apiKey"/,
    );
    assert.throws(
      () => tailscaleAccess({ type: TAILSCALE_CREDENTIAL, data: { apiKey: "key", tailnet: " " } }),
      /no "tailnet"/,
    );
  });

  it("tests the key by listing devices in the tailnet", async () => {
    const calls = mockFetch([{ body: { devices: [] } }]);
    await tailscaleCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/v2/tailnet/example.com/devices");
    assert.equal(headersOf(calls[0]).authorization, "Bearer tskey-api-secret");
  });

  it("fails the test with the Tailscale message", async () => {
    mockFetch([{ status: 401, body: { message: "Invalid API key" } }]);
    await assert.rejects(
      Promise.resolve(tailscaleCredential.test?.(credential as never)),
      /Invalid API key.*did not accept the API key/,
    );
  });
});

describe("tailscale requests", () => {
  it("lists devices", () => {
    const request = buildRequest(
      tailscaleConfig.parse({ resource: "device", operation: "list" }),
      "example.com",
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/v2/tailnet/example.com/devices",
    });
  });

  it("gets a device", () => {
    const request = buildRequest(
      tailscaleConfig.parse({ resource: "device", operation: "get", deviceId: "12345" }),
      "example.com",
    );
    assert.deepEqual(request, { method: "GET", path: "/api/v2/device/12345" });
  });

  it("authorizes a device", () => {
    const request = buildRequest(
      tailscaleConfig.parse({ resource: "device", operation: "authorize", deviceId: "12345" }),
      "example.com",
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/v2/device/12345/authorized",
      body: { authorized: true },
    });
  });

  it("deletes a device", () => {
    const request = buildRequest(
      tailscaleConfig.parse({ resource: "device", operation: "delete", deviceId: "12345" }),
      "example.com",
    );
    assert.deepEqual(request, { method: "DELETE", path: "/api/v2/device/12345" });
  });

  it("gets DNS nameservers", () => {
    const request = buildRequest(
      tailscaleConfig.parse({ resource: "dns", operation: "getNameservers" }),
      "example.com",
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/api/v2/tailnet/example.com/dns/nameservers",
    });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      tailscaleConfig.parse({ resource: "device", operation: "get", deviceId: "a/b" }),
      "example.com",
    );
    assert.equal(request.path, "/api/v2/device/a%2Fb");

    const nameservers = buildRequest(
      tailscaleConfig.parse({ resource: "dns", operation: "getNameservers" }),
      "my/tailnet",
    );
    assert.equal(nameservers.path, "/api/v2/tailnet/my%2Ftailnet/dns/nameservers");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () =>
        buildRequest(
          tailscaleConfig.parse({ resource: "device", operation: "get" }),
          "example.com",
        ),
      /needs "deviceId"/,
    );
    assert.throws(
      () =>
        buildRequest(tailscaleConfig.parse({ resource: "dns", operation: "getNameservers" }), " "),
      /needs "tailnet"/,
    );
  });
});

describe("tailscale network calls", () => {
  it("sends auth header and returns data", async () => {
    const calls = mockFetch([{ body: { devices: [{ id: "12345", hostname: "pangolin" }] } }]);
    const result = await run({ resource: "device", operation: "list" });

    assert.equal(calls[0]?.url, "https://api.tailscale.com/api/v2/tailnet/example.com/devices");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0]).authorization, "Bearer tskey-api-secret");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.deepEqual(result, {
      port: "out",
      data: { devices: [{ id: "12345", hostname: "pangolin" }] },
    });
  });

  it("runs get, authorize, and delete device operations", async () => {
    const calls = mockFetch([
      { body: { id: "12345", hostname: "pangolin" } },
      { body: {} },
      { status: 204 },
    ]);

    assert.deepEqual(await run({ resource: "device", operation: "get", deviceId: "12345" }), {
      port: "out",
      data: { id: "12345", hostname: "pangolin" },
    });
    assert.deepEqual(await run({ resource: "device", operation: "authorize", deviceId: "12345" }), {
      port: "out",
      data: {},
    });
    assert.deepEqual(await run({ resource: "device", operation: "delete", deviceId: "12345" }), {
      port: "out",
      data: { success: true },
    });

    assert.equal(urlOf(calls[0]).pathname, "/api/v2/device/12345");
    assert.equal(calls[1]?.init.method, "POST");
    assert.equal(urlOf(calls[1]).pathname, "/api/v2/device/12345/authorized");
    assert.equal(headersOf(calls[1])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[1]), { authorized: true });
    assert.equal(calls[2]?.init.method, "DELETE");
  });

  it("gets DNS nameservers", async () => {
    const calls = mockFetch([{ body: { dns: ["8.8.8.8"], magicDNS: true } }]);
    const result = await run({ resource: "dns", operation: "getNameservers" });

    assert.equal(urlOf(calls[0]).pathname, "/api/v2/tailnet/example.com/dns/nameservers");
    assert.deepEqual(result, { port: "out", data: { dns: ["8.8.8.8"], magicDNS: true } });
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "device", operation: "delete", deviceId: "12345" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Tailscale error shapes and status hints", async () => {
    mockFetch([{ status: 401, body: { message: "Invalid API key" } }]);
    await assert.rejects(
      run({ resource: "device", operation: "list" }),
      /Invalid API key.*did not accept the API key/,
    );

    mockFetch([{ status: 403, body: { message: "Forbidden" } }]);
    await assert.rejects(
      run({ resource: "device", operation: "list" }),
      /Forbidden.*may lack access/,
    );

    mockFetch([{ status: 429, body: { message: "Rate limit exceeded" } }]);
    await assert.rejects(run({ resource: "device", operation: "list" }), /rate limit reached/i);
  });

  it("never leaks the API key in errors", async () => {
    mockFetch([{ status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(
      callTailscale(
        access,
        { method: "GET", path: "/api/v2/tailnet/example.com/devices" },
        options,
      ),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /tskey-api-secret/);
        assert.match(message, /did not accept the API key/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "device", operation: "list" }, null),
      /needs a Tailscale API key credential/,
    );
  });
});

describe("tailscale error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = tailscaleErrorOf("GET /api/v2/tailnet/example.com/devices", 403, {
      message: "Forbidden",
    });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /tskey-api-secret/);
    assert.equal(error.status, 403);
  });
});
