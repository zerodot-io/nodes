// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callPaypal, clearTokenCache, getAccessToken, paypalAccess, paypalErrorOf } from "./api";
import { paypalConfig } from "./config";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const CLIENT_ID = "client-id-123";
const CLIENT_SECRET = "secret-value-456";
const credential = {
  type: "paypal.app",
  data: { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, environment: "sandbox" },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; headers?: Record<string, string> };

function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    return new Response(answer.body === null ? "" : JSON.stringify(answer.body ?? {}), {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const headerOf = (call: Call | undefined, name: string) =>
  (call?.init.headers as Record<string, string> | undefined)?.[name];

const bodyOf = (call: Call | undefined) =>
  call?.init.body ? JSON.parse(String(call.init.body)) : undefined;

const build = (config: Record<string, unknown>) => buildRequest(paypalConfig.parse(config));

const run = async (config: Record<string, unknown>, cred = credential) => {
  const definition = def("paypal.api");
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

afterEach(() => {
  mock.restoreAll();
  clearTokenCache();
});

describe("paypal config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(paypalConfig.safeParse({ resource: "order", operation: "list" }).success, false);
    assert.equal(paypalConfig.safeParse({ resource: "invoice", operation: "list" }).success, true);
  });
});

describe("paypal credential", () => {
  it("acquires a token on test", async () => {
    const calls = mockFetch([{ body: { access_token: "tok_1", expires_in: 3600 } }]);
    const cred = credentialTypes.find((entry) => entry.type === "paypal.app");
    assert.ok(cred);
    await cred.test?.(credential as never);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.url, "https://api-m.sandbox.paypal.com/v1/oauth2/token");
    assert.equal(
      headerOf(calls[0], "authorization"),
      `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}`,
    );
  });

  it("uses live base URL", async () => {
    const calls = mockFetch([{ body: { access_token: "tok_1", expires_in: 3600 } }]);
    const cred = credentialTypes.find((entry) => entry.type === "paypal.app");
    assert.ok(cred);
    await cred.test?.({
      ...credential,
      data: { ...credential.data, environment: "live" },
    } as never);
    assert.equal(calls[0]?.url, "https://api-m.paypal.com/v1/oauth2/token");
  });
});

describe("paypal request", () => {
  it("builds order create", () => {
    const { call } = build({
      resource: "order",
      operation: "create",
      intent: "CAPTURE",
      purchaseUnits: '[{"amount":{"currency_code":"USD","value":"10.00"}}]',
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/v2/checkout/orders");
    assert.equal(call.requestId, true);
    assert.deepEqual(call.body, {
      intent: "CAPTURE",
      purchase_units: [{ amount: { currency_code: "USD", value: "10.00" } }],
    });
  });

  it("builds order get and capture", () => {
    assert.equal(
      build({ resource: "order", operation: "get", id: "ORDER1" }).call.path,
      "/v2/checkout/orders/ORDER1",
    );
    const capture = build({ resource: "order", operation: "capture", id: "ORDER1" }).call;
    assert.equal(capture.path, "/v2/checkout/orders/ORDER1/capture");
    assert.equal(capture.requestId, true);
  });

  it("builds invoice operations", () => {
    const draft = build({
      resource: "invoice",
      operation: "createDraft",
      invoice: '{"detail":{"invoice_number":"INV-1"}}',
    }).call;
    assert.equal(draft.path, "/v2/invoicing/invoices");
    assert.deepEqual(draft.body, { detail: { invoice_number: "INV-1" } });

    const send = build({ resource: "invoice", operation: "send", id: "INV2-1" }).call;
    assert.equal(send.path, "/v2/invoicing/invoices/INV2-1/send");
    assert.deepEqual(send.body, { send_to_recipient: true });
    assert.equal(send.requestId, true);

    const list = build({
      resource: "invoice",
      operation: "list",
      page: 2,
      pageSize: 25,
      totalRequired: true,
    }).call;
    assert.equal(list.path, "/v2/invoicing/invoices");
    assert.deepEqual(list.query, { page: 2, page_size: 25, total_required: true });
  });

  it("builds payout operations", () => {
    const batch = build({
      resource: "payout",
      operation: "createBatch",
      senderBatchHeader: '{"sender_batch_id":"b1","email_subject":"Payout"}',
      items:
        '[{"recipient_type":"EMAIL","amount":{"value":"10.00","currency":"USD"},"receiver":"a@b.com"}]',
    }).call;
    assert.equal(batch.path, "/v1/payments/payouts");
    assert.equal(batch.requestId, true);
    assert.equal(
      ((batch.body?.sender_batch_header ?? {}) as Record<string, unknown>).sender_batch_id,
      "b1",
    );

    assert.equal(
      build({ resource: "payout", operation: "getBatch", id: "BATCH1" }).call.path,
      "/v1/payments/payouts/BATCH1",
    );
    assert.equal(
      build({ resource: "payout", operation: "getItem", id: "ITEM1" }).call.path,
      "/v1/payments/payouts-item/ITEM1",
    );
  });

  it("validates ids and json", () => {
    assert.throws(() => build({ resource: "order", operation: "get" }), /needs "id"/);
    assert.throws(
      () => build({ resource: "order", operation: "get", id: "bad/id" }),
      /not a valid ID/,
    );
    assert.throws(
      () => build({ resource: "order", operation: "create", purchaseUnits: "{" }),
      /must be valid JSON/,
    );
    assert.throws(
      () => build({ resource: "order", operation: "create", purchaseUnits: "{}" }),
      /must be a JSON array/,
    );
  });
});

describe("paypal api", () => {
  it("caches tokens until near expiry", async () => {
    const calls = mockFetch([
      { body: { access_token: "tok_1", expires_in: 3600 } },
      { body: { id: "ORDER1" } },
      { body: { id: "ORDER2" } },
    ]);
    const access = paypalAccess(credential);

    await callPaypal(access, { method: "GET", path: "/v2/checkout/orders/ORDER1" }, options);
    await callPaypal(access, { method: "GET", path: "/v2/checkout/orders/ORDER2" }, options);

    assert.equal(calls.length, 3);
    assert.equal(calls[0]?.url, "https://api-m.sandbox.paypal.com/v1/oauth2/token");
    assert.equal(headerOf(calls[1], "authorization"), "Bearer tok_1");
    assert.equal(headerOf(calls[2], "authorization"), "Bearer tok_1");
  });

  it("refreshes token once on 401", async () => {
    const calls = mockFetch([
      { body: { access_token: "tok_old", expires_in: 3600 } },
      { body: { name: "AUTH", message: "bad" }, status: 401 },
      { body: { access_token: "tok_new", expires_in: 3600 } },
      { body: { id: "ORDER1", status: "COMPLETED" } },
    ]);
    const access = paypalAccess(credential);

    const data = await callPaypal(
      access,
      { method: "GET", path: "/v2/checkout/orders/ORDER1" },
      options,
    );

    assert.deepEqual(data, { id: "ORDER1", status: "COMPLETED" });
    assert.equal(calls.length, 4);
    assert.equal(headerOf(calls[1], "authorization"), "Bearer tok_old");
    assert.equal(headerOf(calls[3], "authorization"), "Bearer tok_new");
  });

  it("adds PayPal-Request-Id for mutations", async () => {
    const calls = mockFetch([
      { body: { access_token: "tok_1", expires_in: 3600 } },
      { body: { id: "ORDER1" } },
    ]);
    const access = paypalAccess(credential);

    await callPaypal(
      access,
      { method: "POST", path: "/v2/checkout/orders/ORDER1/capture", requestId: true },
      options,
    );

    const requestId = headerOf(calls[1], "paypal-request-id");
    assert.equal(typeof requestId, "string");
    assert.ok((requestId?.length ?? 0) > 10);
  });

  it("sends the same PayPal-Request-Id on the retry after 401", async () => {
    const calls = mockFetch([
      { body: { access_token: "tok_old", expires_in: 3600 } },
      { status: 401, body: { name: "AUTHENTICATION_FAILURE" } },
      { body: { access_token: "tok_new", expires_in: 3600 } },
      { body: { id: "ORDER1" } },
    ]);
    const access = paypalAccess(credential);

    await callPaypal(
      access,
      { method: "POST", path: "/v2/checkout/orders/ORDER1/capture", requestId: true },
      options,
    );

    assert.equal(calls.length, 4);
    const first = headerOf(calls[1], "paypal-request-id");
    assert.equal(typeof first, "string");
    assert.equal(headerOf(calls[3], "paypal-request-id"), first);
  });

  it("formats errors without secrets", async () => {
    mockFetch([
      { body: { access_token: "tok_1", expires_in: 3600 } },
      {
        body: {
          name: "INVALID_REQUEST",
          message: "Bad request",
          debug_id: "dbg123",
          details: [{ issue: "x" }],
          links: [{ href: "https://example.test" }],
        },
        status: 400,
      },
    ]);
    const access = paypalAccess(credential);

    await assert.rejects(
      () => callPaypal(access, { method: "GET", path: "/v2/checkout/orders/BAD" }, options),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /PayPal GET \/v2\/checkout\/orders\/BAD failed \(400\)/);
        assert.match(error.message, /Bad request/);
        assert.match(error.message, /INVALID_REQUEST/);
        assert.match(error.message, /dbg123/);
        assert.doesNotMatch(error.message, /secret-value-456/);
        assert.doesNotMatch(error.message, /tok_1/);
        return true;
      },
    );
  });
});

describe("paypal node", () => {
  it("runs an operation end-to-end", async () => {
    const calls = mockFetch([
      { body: { access_token: "tok_1", expires_in: 3600 } },
      { body: { id: "ORDER1", status: "CREATED" } },
    ]);

    const result = await run({
      resource: "order",
      operation: "create",
      intent: "CAPTURE",
      purchaseUnits: '[{"amount":{"currency_code":"USD","value":"10.00"}}]',
    });

    assert.deepEqual(result, { port: "out", data: { id: "ORDER1", status: "CREATED" } });
    assert.equal(calls[1]?.url, "https://api-m.sandbox.paypal.com/v2/checkout/orders");
    assert.deepEqual(bodyOf(calls[1]), {
      intent: "CAPTURE",
      purchase_units: [{ amount: { currency_code: "USD", value: "10.00" } }],
    });
  });
});

describe("paypalErrorOf", () => {
  it("includes name and debug id", () => {
    const err = paypalErrorOf("GET /x", 422, {
      name: "UNPROCESSABLE_ENTITY",
      message: "Nope",
      debug_id: "d1",
    });
    assert.match(err.message, /UNPROCESSABLE_ENTITY/);
    assert.match(err.message, /d1/);
  });
});

describe("getAccessToken", () => {
  it("throws on missing token", async () => {
    mockFetch([{ body: { expires_in: 3600 } }]);
    await assert.rejects(
      () => getAccessToken(paypalAccess(credential), options),
      /Missing access token/,
    );
  });
});
