// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callRazorpay, RAZORPAY_CREDENTIAL, razorpayAccess, razorpayErrorOf } from "./api";
import { razorpayConfig } from "./config";
import { razorpayCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { keyId: "rzp_test_id", keySecret: "rzp_test_secret" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: RAZORPAY_CREDENTIAL,
  data: { keyId: "rzp_test_id", keySecret: "rzp_test_secret" },
};

const basicAuth = `Basic ${Buffer.from(`${access.keyId}:${access.keySecret}`).toString("base64")}`;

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

const _bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("razorpay.api");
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

describe("razorpay config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      razorpayConfig.safeParse({ resource: "payment", operation: "unknown" }).success,
      false,
    );
    assert.equal(
      razorpayConfig.safeParse({ resource: "payment", operation: "getMany" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["razorpay.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["razorpay.apiKey"],
    );
  });
});

describe("razorpay credential", () => {
  it("needs the right type and keys", () => {
    assert.throws(() => razorpayAccess(null), /needs a Razorpay API key credential/);
    assert.throws(
      () => razorpayAccess({ type: RAZORPAY_CREDENTIAL, data: { keyId: " ", keySecret: "s" } }),
      /no "keyId"/,
    );
    assert.throws(
      () => razorpayAccess({ type: RAZORPAY_CREDENTIAL, data: { keyId: "k", keySecret: " " } }),
      /no "keySecret"/,
    );
  });

  it("tests the key with payments count 1", async () => {
    const calls = mockFetch([{ body: { entity: "collection", count: 0, items: [] } }]);
    await razorpayCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v1/payments");
    assert.equal(urlOf(calls[0]).searchParams.get("count"), "1");
    assert.equal(headersOf(calls[0]).authorization, basicAuth);
  });

  it("fails the test with the Razorpay message", async () => {
    mockFetch([{ status: 401, body: { error: { description: "bad key" } } }]);
    await assert.rejects(
      Promise.resolve(razorpayCredential.test?.(credential as never)),
      /bad key|did not accept the API key/,
    );
  });
});

describe("razorpay requests", () => {
  it("captures a payment", () => {
    const request = buildRequest(
      razorpayConfig.parse({
        resource: "payment",
        operation: "capture",
        paymentId: "pay_123",
        amount: 500,
        currency: "INR",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/payments/pay_123/capture",
      body: { amount: 500, currency: "INR" },
    });
  });

  it("gets and lists payments", () => {
    assert.deepEqual(
      buildRequest(
        razorpayConfig.parse({ resource: "payment", operation: "get", paymentId: "pay_1" }),
      ),
      { method: "GET", path: "/payments/pay_1" },
    );
    assert.deepEqual(
      buildRequest(
        razorpayConfig.parse({
          resource: "payment",
          operation: "getMany",
          from: 10,
          to: 20,
          count: 5,
          skip: 1,
        }),
      ),
      { method: "GET", path: "/payments", query: { count: 5, skip: 1, from: 10, to: 20 } },
    );
  });

  it("creates and gets orders", () => {
    assert.deepEqual(
      buildRequest(
        razorpayConfig.parse({
          resource: "order",
          operation: "create",
          amount: 1000,
          currency: "INR",
          receipt: "rcpt_1",
          notes: { source: "api" },
        }),
      ),
      {
        method: "POST",
        path: "/orders",
        body: { amount: 1000, currency: "INR", receipt: "rcpt_1", notes: { source: "api" } },
      },
    );
    assert.deepEqual(
      buildRequest(
        razorpayConfig.parse({ resource: "order", operation: "get", orderId: "order_1" }),
      ),
      { method: "GET", path: "/orders/order_1" },
    );
  });

  it("creates, gets, and lists refunds", () => {
    assert.deepEqual(
      buildRequest(
        razorpayConfig.parse({
          resource: "refund",
          operation: "create",
          paymentId: "pay_1",
          amount: 100,
          speed: "optimum",
          receipt: "r1",
          notes: { reason: "test" },
        }),
      ),
      {
        method: "POST",
        path: "/payments/pay_1/refund",
        body: { amount: 100, speed: "optimum", receipt: "r1", notes: { reason: "test" } },
      },
    );
    assert.deepEqual(
      buildRequest(
        razorpayConfig.parse({ resource: "refund", operation: "get", refundId: "rfnd_1" }),
      ),
      { method: "GET", path: "/refunds/rfnd_1" },
    );
    assert.deepEqual(
      buildRequest(razorpayConfig.parse({ resource: "refund", operation: "getMany", count: 2 })),
      { method: "GET", path: "/refunds", query: { count: 2 } },
    );
  });

  it("creates and gets customers", () => {
    assert.deepEqual(
      buildRequest(
        razorpayConfig.parse({
          resource: "customer",
          operation: "create",
          name: "Ada",
          contact: "9999999999",
          email: "ada@example.com",
          failExisting: true,
          notes: { tier: "gold" },
        }),
      ),
      {
        method: "POST",
        path: "/customers",
        body: {
          name: "Ada",
          contact: "9999999999",
          email: "ada@example.com",
          fail_existing: 1,
          notes: { tier: "gold" },
        },
      },
    );
    assert.deepEqual(
      buildRequest(
        razorpayConfig.parse({ resource: "customer", operation: "get", customerId: "cust_1" }),
      ),
      { method: "GET", path: "/customers/cust_1" },
    );
  });

  it("creates invoices with customer object or customer_id", () => {
    const withCustomer = buildRequest(
      razorpayConfig.parse({
        resource: "invoice",
        operation: "create",
        customerName: "Ada",
        customerEmail: "ada@example.com",
        customerContact: "9999999999",
        lineItems: [{ name: "Plan", amount: 1000, quantity: 1, description: "Monthly" }],
        currency: "INR",
      }),
    );
    assert.deepEqual(withCustomer, {
      method: "POST",
      path: "/invoices",
      body: {
        type: "invoice",
        customer: { name: "Ada", email: "ada@example.com", contact: "9999999999" },
        line_items: [{ name: "Plan", amount: 1000, quantity: 1, description: "Monthly" }],
        currency: "INR",
      },
    });

    const withId = buildRequest(
      razorpayConfig.parse({
        resource: "invoice",
        operation: "create",
        customerId: "cust_1",
        lineItems: [{ name: "Plan", amount: 1000, quantity: 1 }],
      }),
    );
    assert.deepEqual(withId.body?.customer_id, "cust_1");
    assert.equal(withId.body?.customer, undefined);
  });

  it("issues, cancels, gets, and lists invoices", () => {
    assert.deepEqual(
      buildRequest(
        razorpayConfig.parse({ resource: "invoice", operation: "issue", invoiceId: "inv_1" }),
      ),
      { method: "POST", path: "/invoices/inv_1/issue" },
    );
    assert.deepEqual(
      buildRequest(
        razorpayConfig.parse({ resource: "invoice", operation: "cancel", invoiceId: "inv_1" }),
      ),
      { method: "POST", path: "/invoices/inv_1/cancel" },
    );
    assert.deepEqual(
      buildRequest(
        razorpayConfig.parse({ resource: "invoice", operation: "get", invoiceId: "inv_1" }),
      ),
      { method: "GET", path: "/invoices/inv_1" },
    );
    assert.deepEqual(
      buildRequest(razorpayConfig.parse({ resource: "invoice", operation: "getMany", skip: 10 })),
      { method: "GET", path: "/invoices", query: { skip: 10 } },
    );
  });

  it("encodes IDs in paths", () => {
    const request = buildRequest(
      razorpayConfig.parse({ resource: "payment", operation: "get", paymentId: "pay/123" }),
    );
    assert.equal(request.path, "/payments/pay%2F123");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () =>
        buildRequest(
          razorpayConfig.parse({ resource: "payment", operation: "capture", paymentId: "p" }),
        ),
      /needs .*amount|needs .*currency|amount|currency/,
    );
    assert.throws(
      () =>
        buildRequest(razorpayConfig.parse({ resource: "order", operation: "create", amount: 1 })),
      /currency/,
    );
  });
});

describe("razorpay network calls", () => {
  it("sends basic auth and JSON body", async () => {
    const calls = mockFetch([{ body: { id: "pay_123" } }]);
    const result = await run({
      resource: "payment",
      operation: "get",
      paymentId: "pay_123",
    });
    assert.equal(calls[0]?.url, "https://api.razorpay.com/v1/payments/pay_123");
    assert.equal(headersOf(calls[0]).authorization, basicAuth);
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.equal(headersOf(calls[0])["user-agent"], "zerodot");
    assert.deepEqual(result, { port: "out", data: { id: "pay_123" } });
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({
      resource: "invoice",
      operation: "issue",
      invoiceId: "inv_1",
    });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Razorpay error shapes and 429 retry-after", async () => {
    mockFetch([{ status: 400, body: { error: { description: "Bad request", field: "amount" } } }]);
    await assert.rejects(
      run({ resource: "payment", operation: "get", paymentId: "pay_1" }),
      /Bad request/,
    );

    mockFetch([
      {
        status: 429,
        body: { error: { description: "Too many" } },
        headers: { "retry-after": "2" },
      },
    ]);
    await assert.rejects(
      run({ resource: "payment", operation: "get", paymentId: "pay_1" }),
      /rate limit.*Retry after 2 seconds/i,
    );
  });

  it("never leaks the key secret in errors", async () => {
    mockFetch([{ status: 401, body: { error: { description: "bad key" } } }]);
    await assert.rejects(
      callRazorpay(access, { method: "GET", path: "/payments" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /rzp_test_secret/);
        assert.match(message, /did not accept the API key/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "payment", operation: "get", paymentId: "pay_1" }, null),
      /needs a Razorpay API key credential/,
    );
  });
});

describe("razorpay error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = razorpayErrorOf("GET /payments", 403, {
      error: { description: "forbidden" },
    });
    assert.match(error.message, /forbidden/);
    assert.doesNotMatch(error.message, /rzp_test_secret/);
    assert.equal(error.status, 403);
  });

  it("includes retry-after for 429", () => {
    const headers = new Headers({ "retry-after": "5" });
    const error = razorpayErrorOf(
      "GET /payments",
      429,
      { error: { description: "slow down" } },
      headers,
    );
    assert.match(error.message, /Retry after 5 seconds/);
  });
});
