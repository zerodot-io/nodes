// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { CLOUDFLARE_CREDENTIAL, cloudflareAccess, cloudflareErrorOf } from "./api";
import { cloudflareConfig } from "./config";
import { cloudflareCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
void options;
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: CLOUDFLARE_CREDENTIAL, data: { apiToken: "cf-token" } };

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
  const definition = def("cloudflare.api");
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

describe("cloudflare config", () => {
  it("checks operation belongs to resource", () => {
    assert.equal(
      cloudflareConfig.safeParse({ resource: "zone", operation: "create" }).success,
      false,
    );
    assert.equal(cloudflareConfig.safeParse({ resource: "zone", operation: "list" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["cloudflare.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["cloudflare.apiToken"],
    );
  });
});

describe("cloudflare credential", () => {
  it("needs the right type and token", () => {
    assert.throws(() => cloudflareAccess(null), /needs a Cloudflare API token credential/);
    assert.throws(
      () => cloudflareAccess({ type: CLOUDFLARE_CREDENTIAL, data: { apiToken: " " } }),
      /no "apiToken"/,
    );
  });

  it("tests the token", async () => {
    const calls = mockFetch([{ body: { success: true, result: { status: "active" } } }]);
    await cloudflareCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/client/v4/user/tokens/verify");
    assert.equal(headersOf(calls[0]).authorization, "Bearer cf-token");
  });
});

describe("cloudflare requests", () => {
  it("builds zone and dns requests", () => {
    assert.deepEqual(
      buildRequest(cloudflareConfig.parse({ resource: "zone", operation: "list" })),
      {
        method: "GET",
        path: "/zones",
        query: { page: undefined, per_page: undefined },
      },
    );

    assert.equal(
      buildRequest(cloudflareConfig.parse({ resource: "zone", operation: "get", zoneId: "z1" }))
        .path,
      "/zones/z1",
    );

    const create = buildRequest(
      cloudflareConfig.parse({
        resource: "dnsRecord",
        operation: "create",
        zoneId: "z1",
        name: "www",
        recordType: "A",
        content: "1.2.3.4",
        ttl: 120,
        proxied: true,
      }),
    );
    assert.equal(create.method, "POST");
    assert.equal(create.path, "/zones/z1/dns_records");
    assert.deepEqual(create.body, {
      type: "A",
      name: "www",
      content: "1.2.3.4",
      ttl: 120,
      proxied: true,
    });

    const update = buildRequest(
      cloudflareConfig.parse({
        resource: "dnsRecord",
        operation: "update",
        zoneId: "z1",
        recordId: "r1",
        content: "2.3.4.5",
      }),
    );
    assert.equal(update.method, "PATCH");
    assert.equal(update.path, "/zones/z1/dns_records/r1");
    assert.deepEqual(update.body, { content: "2.3.4.5" });

    const del = buildRequest(
      cloudflareConfig.parse({
        resource: "dnsRecord",
        operation: "delete",
        zoneId: "z1",
        recordId: "r1",
      }),
    );
    assert.equal(del.method, "DELETE");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(cloudflareConfig.parse({ resource: "zone", operation: "get" })),
      /needs "zoneId"/,
    );
    assert.throws(
      () =>
        buildRequest(
          cloudflareConfig.parse({
            resource: "dnsRecord",
            operation: "create",
            zoneId: "z1",
            name: "a",
          }),
        ),
      /needs "recordType"/,
    );
  });
});

describe("cloudflare network calls", () => {
  it("runs list and create", async () => {
    const calls = mockFetch([
      { body: { success: true, result: [{ id: "z1" }] } },
      { body: { success: true, result: { id: "r1" } } },
    ]);

    const list = await run({ resource: "zone", operation: "list", page: 1, perPage: 20 });
    assert.equal(urlOf(calls[0]).pathname, "/client/v4/zones");
    assert.equal(urlOf(calls[0]).searchParams.get("page"), "1");
    assert.equal(urlOf(calls[0]).searchParams.get("per_page"), "20");
    assert.deepEqual(list, { port: "out", data: { success: true, result: [{ id: "z1" }] } });

    const create = await run({
      resource: "dnsRecord",
      operation: "create",
      zoneId: "z1",
      name: "www",
      recordType: "A",
      content: "1.2.3.4",
    });
    assert.equal(headersOf(calls[1]).authorization, "Bearer cf-token");
    assert.deepEqual(bodyOf(calls[1]), { type: "A", name: "www", content: "1.2.3.4" });
    assert.deepEqual(create, { port: "out", data: { success: true, result: { id: "r1" } } });
  });

  it("maps errors", () => {
    const error = cloudflareErrorOf("GET /zones", 403, { errors: [{ message: "Forbidden" }] });
    assert.match(error.message, /Cloudflare GET \/zones failed \(403\)/);
    assert.match(error.message, /Forbidden/);
    assert.match(error.message, /lack permission/);
  });
});
