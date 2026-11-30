// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { loadOptionsProblems, type NodeDefinition, type WebhookContext } from "@zerodot/node-sdk";
import { z } from "zod";
import { basicAuth, callWoo, callWooList, storeUrlOf, WooError, wooAccess } from "./api";
import { woocommerceConfig } from "./config";
import { credentialTypes, nodes } from "./index";
import { buildRequest, idsOf } from "./request";
import { checkWooEvent, EVENTS, triggerConfig, verifyWooSignature, wooSignature } from "./trigger";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const KEY = `ck_${"a".repeat(8)}`;
const SECRET = `cs_${"b".repeat(8)}`;
const access = {
  url: "https://shop.example",
  consumerKey: KEY,
  consumerSecret: SECRET,
  inQuery: false,
};
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: "woocommerce.api",
  data: { url: "https://shop.example/", consumerKey: KEY, consumerSecret: SECRET },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    return new Response(answer.status === 204 ? null : JSON.stringify(answer.body ?? {}), {
      status: answer.status ?? 200,
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const urlOf = (call: Call | undefined) => new URL(call?.url ?? "");

const run = async (config: Record<string, unknown>) => {
  const definition = def("woocommerce.api");
  return await definition.run({
    config: definition.config.parse(config),
    input: null,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

const build = (config: Record<string, unknown>) => buildRequest(woocommerceConfig.parse(config));

afterEach(() => mock.restoreAll());

describe("woocommerce access", () => {
  it("reads the credential and cleans the address", () => {
    assert.deepEqual(wooAccess(credential), access);
    assert.equal(storeUrlOf("https://shop.example/blog//"), "https://shop.example/blog");
    assert.throws(() => storeUrlOf("ftp://shop.example"), /https/);
    assert.throws(() => storeUrlOf("http://shop.example"), /must start with https/);
    assert.throws(() => storeUrlOf("not a url"), /not an address/);
  });

  it("reads the query option", () => {
    const query = wooAccess({
      ...credential,
      data: { ...credential.data, includeCredentialsInQuery: "true" },
    });
    assert.equal(query.inQuery, true);
  });

  it("needs a WooCommerce credential with all fields", () => {
    assert.throws(() => wooAccess(null), /WooCommerce credential/);
    assert.throws(
      () => wooAccess({ type: "woocommerce.api", data: { url: "https://a.b" } }),
      /no "consumerKey"/,
    );
  });
});

describe("woocommerce call", () => {
  it("sends Basic auth to the v3 API", async () => {
    const calls = mockFetch([{ body: { id: 1 } }]);
    const answer = await callWoo(access, { method: "GET", path: "/products/1" }, options);
    assert.deepEqual(answer, { id: 1 });
    const call = calls[0];
    assert.equal(
      urlOf(call).origin + urlOf(call).pathname,
      "https://shop.example/wp-json/wc/v3/products/1",
    );
    const headers = call?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, basicAuth(access));
    assert.equal(
      headers.authorization,
      `Basic ${Buffer.from(`${KEY}:${SECRET}`).toString("base64")}`,
    );
    assert.equal(urlOf(call).searchParams.has("consumer_key"), false);
  });

  it("sends the key and the secret in the query when set", async () => {
    const calls = mockFetch([{ body: {} }]);
    await callWoo({ ...access, inQuery: true }, { method: "GET", path: "/products" }, options);
    const url = urlOf(calls[0]);
    assert.equal(url.searchParams.get("consumer_key"), KEY);
    assert.equal(url.searchParams.get("consumer_secret"), SECRET);
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, undefined);
  });

  it("sends the JSON body and skips empty query values", async () => {
    const calls = mockFetch([{ body: {} }]);
    await callWoo(
      access,
      { method: "POST", path: "/orders", query: { a: "", b: undefined, c: 1 }, body: { x: 1 } },
      options,
    );
    assert.equal(calls[0]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[0]), { x: 1 });
    assert.equal(urlOf(calls[0]).search, "?c=1");
  });

  it("gives the message of WooCommerce for an error, without the secret", async () => {
    mockFetch([
      {
        status: 401,
        body: { code: "woocommerce_rest_cannot_view", message: "Sorry, <b>no</b> access." },
      },
    ]);
    await assert.rejects(
      callWoo(access, { method: "GET", path: "/orders" }, options),
      (error: unknown) => {
        assert.ok(error instanceof WooError);
        assert.equal(error.status, 401);
        assert.match(error.message, /Sorry, no access/);
        assert.match(error.message, /woocommerce_rest_cannot_view/);
        assert.match(error.message, /did not accept/);
        assert.equal(error.message.includes(SECRET), false);
        return true;
      },
    );
  });
});

describe("woocommerce pagination", () => {
  const page = (size: number, from = 0) =>
    Array.from({ length: size }, (_, at) => ({ id: from + at }));

  it("reads all pages with per_page 100 until a short page", async () => {
    const calls = mockFetch([
      { body: page(100) },
      { body: page(100, 100) },
      { body: page(7, 200) },
    ]);
    const items = await callWooList(
      access,
      { method: "GET", path: "/orders", query: { status: "any" } },
      null,
      options,
    );
    assert.equal(items.length, 207);
    assert.deepEqual(
      calls.map((call) => [
        urlOf(call).searchParams.get("per_page"),
        urlOf(call).searchParams.get("page"),
      ]),
      [
        ["100", "1"],
        ["100", "2"],
        ["100", "3"],
      ],
    );
    assert.equal(urlOf(calls[0]).searchParams.get("status"), "any");
  });

  it("stops at the limit and keeps one page size", async () => {
    const calls = mockFetch([{ body: page(100) }, { body: page(100, 100) }]);
    const items = await callWooList(access, { method: "GET", path: "/products" }, 150, options);
    assert.equal(items.length, 150);
    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[1]).searchParams.get("per_page"), "100");
    assert.equal(urlOf(calls[1]).searchParams.get("page"), "2");
  });

  it("uses a small page for a small limit", async () => {
    const calls = mockFetch([{ body: page(5) }]);
    const items = await callWooList(access, { method: "GET", path: "/products" }, 5, options);
    assert.equal(items.length, 5);
    assert.equal(calls.length, 1);
    assert.equal(urlOf(calls[0]).searchParams.get("per_page"), "5");
  });

  it("returns an empty list for an empty page", async () => {
    mockFetch([{ body: [] }]);
    assert.deepEqual(
      await callWooList(access, { method: "GET", path: "/customers" }, null, options),
      [],
    );
  });
});

describe("woocommerce config", () => {
  it("has the defaults of the reference node", () => {
    const config = woocommerceConfig.parse({});
    assert.equal(config.resource, "product");
    assert.equal(config.operation, "create");
    assert.equal(config.returnAll, false);
    assert.equal(config.limit, 50);
  });

  it("has an action for each resource and operation", () => {
    const actions = def("woocommerce.api").actions ?? [];
    assert.equal(actions.length, 15);
    for (const resource of ["customer", "order", "product"]) {
      for (const operation of ["create", "delete", "get", "getAll", "update"]) {
        assert.ok(
          actions.some((a) => a.config.resource === resource && a.config.operation === operation),
          `${resource} ${operation}`,
        );
      }
    }
  });

  it("exports the nodes and the credential", () => {
    assert.deepEqual(nodes.map((node) => node.type).sort(), [
      "trigger.woocommerce",
      "woocommerce.api",
    ]);
    assert.equal(credentialTypes[0]?.type, "woocommerce.api");
  });
});

describe("customer requests", () => {
  it("create", () => {
    const request = build({
      resource: "customer",
      operation: "create",
      email: "ada@example.com",
      customerAdditionalFields: {
        username: "ada",
        password: "pw",
        first_name: "Ada",
        billing: { city: "London", address_1: "1 Road" },
        meta_data: [{ key: "k", value: "v" }],
      },
    });
    assert.equal(request.call.method, "POST");
    assert.equal(request.call.path, "/customers");
    assert.deepEqual(request.call.body, {
      email: "ada@example.com",
      username: "ada",
      password: "pw",
      first_name: "Ada",
      billing: { city: "London", address_1: "1 Road" },
      meta_data: [{ key: "k", value: "v" }],
    });
  });

  it("create needs an email", () => {
    assert.throws(() => build({ resource: "customer", operation: "create" }), /needs "email"/);
  });

  it("delete forces the delete", () => {
    const request = build({ resource: "customer", operation: "delete", customerId: "7" });
    assert.deepEqual(request.call, {
      method: "DELETE",
      path: "/customers/7",
      query: { force: true },
    });
  });

  it("get", () => {
    const request = build({ resource: "customer", operation: "get", customerId: "7" });
    assert.deepEqual(request.call, { method: "GET", path: "/customers/7" });
  });

  it("get many with filters", () => {
    const request = build({
      resource: "customer",
      operation: "getAll",
      customerFilters: { email: "a@b.co", order: "asc", orderby: "registered_date" },
    });
    assert.equal(request.list, true);
    assert.deepEqual(request.call, {
      method: "GET",
      path: "/customers",
      query: { email: "a@b.co", order: "asc", orderby: "registered_date" },
    });
  });

  it("update", () => {
    const request = build({
      resource: "customer",
      operation: "update",
      customerId: "7",
      customerUpdateFields: { last_name: "Lovelace", shipping: { country: "GB" } },
    });
    assert.equal(request.call.method, "PUT");
    assert.equal(request.call.path, "/customers/7");
    assert.deepEqual(request.call.body, { last_name: "Lovelace", shipping: { country: "GB" } });
  });

  it("rejects an ID that is not a number (no path tricks)", () => {
    assert.throws(
      () => build({ resource: "customer", operation: "get", customerId: "7/../orders" }),
      /not a valid ID/,
    );
    assert.throws(() => build({ resource: "customer", operation: "get" }), /needs "customerId"/);
  });
});

describe("product requests", () => {
  it("create", () => {
    const request = build({
      resource: "product",
      operation: "create",
      name: "Shirt",
      productAdditionalFields: {
        type: "simple",
        regularPrice: "19.99",
        salePrice: "9.99",
        manageStock: true,
        stockQuantity: 5,
        stockStatus: "instock",
        catalogVisibility: "visible",
        shortDescription: "Short",
        dateOnSaleFrom: "2025-01-01T00:00:00",
        soldIndividually: true,
        categories: "12, 15",
        tags: "3",
        crossSellIds: "1,2",
        upsellIds: "9",
        parentId: "4",
        sku: "S-1",
      },
      dimensions: { height: "1", length: "2", width: "3" },
      images: [{ src: "https://x.test/a.png", alt: "A", name: "a" }],
      metadata: [{ key: "k", value: "v" }],
    });
    assert.equal(request.call.method, "POST");
    assert.equal(request.call.path, "/products");
    assert.deepEqual(request.call.body, {
      name: "Shirt",
      type: "simple",
      regular_price: "19.99",
      sale_price: "9.99",
      manage_stock: true,
      stock_quantity: 5,
      stock_status: "instock",
      catalog_visibility: "visible",
      short_description: "Short",
      date_on_sale_from: "2025-01-01T00:00:00",
      sold_individually: true,
      categories: [{ id: 12 }, { id: 15 }],
      tags: [{ id: 3 }],
      cross_sell_ids: [1, 2],
      upsell_ids: [9],
      parent_id: 4,
      sku: "S-1",
      dimensions: { height: "1", length: "2", width: "3" },
      images: [{ src: "https://x.test/a.png", alt: "A", name: "a" }],
      meta_data: [{ key: "k", value: "v" }],
    });
  });

  it("create needs a name, and IDs must be numbers", () => {
    assert.throws(() => build({ resource: "product", operation: "create" }), /needs "name"/);
    assert.throws(
      () =>
        build({
          resource: "product",
          operation: "create",
          name: "A",
          productAdditionalFields: { categories: "x" },
        }),
      /not an ID/,
    );
    assert.deepEqual(idsOf(" 1, 2 ,,3", "x", "op"), [1, 2, 3]);
  });

  it("update", () => {
    const request = build({
      resource: "product",
      operation: "update",
      productId: "5",
      productUpdateFields: { name: "New", buttonText: "Buy", externalUrl: "https://x.test" },
    });
    assert.equal(request.call.method, "PUT");
    assert.equal(request.call.path, "/products/5");
    assert.deepEqual(request.call.body, {
      name: "New",
      button_text: "Buy",
      external_url: "https://x.test",
    });
  });

  it("get and delete", () => {
    assert.deepEqual(build({ resource: "product", operation: "get", productId: "5" }).call, {
      method: "GET",
      path: "/products/5",
    });
    assert.deepEqual(build({ resource: "product", operation: "delete", productId: "5" }).call, {
      method: "DELETE",
      path: "/products/5",
      query: { force: true },
    });
  });

  it("get many with options", () => {
    const request = build({
      resource: "product",
      operation: "getAll",
      productOptions: {
        after: "2025-01-01T00:00:00",
        before: "2026-01-01T00:00:00",
        category: "12",
        context: "view",
        featured: true,
        maxPrice: "50",
        minPrice: "5",
        order: "asc",
        orderBy: "date",
        search: "shirt",
        sku: "S-1",
        slug: "shirt",
        status: "publish",
        stockStatus: "instock",
        tag: "3",
        taxClass: "standard",
        type: "simple",
      },
    });
    assert.equal(request.list, true);
    assert.deepEqual(request.call, {
      method: "GET",
      path: "/products",
      query: {
        after: "2025-01-01T00:00:00",
        before: "2026-01-01T00:00:00",
        category: "12",
        context: "view",
        featured: true,
        max_price: "50",
        min_price: "5",
        order: "asc",
        orderby: "date",
        search: "shirt",
        sku: "S-1",
        slug: "shirt",
        status: "publish",
        stock_status: "instock",
        tag: "3",
        tax_class: "standard",
        type: "simple",
      },
    });
  });

  it("leaves featured out when it is off, like the reference node", () => {
    const request = build({
      resource: "product",
      operation: "getAll",
      productOptions: { featured: false },
    });
    assert.deepEqual(request.call.query, {});
  });
});

describe("order requests", () => {
  it("create with all parts", () => {
    const request = build({
      resource: "order",
      operation: "create",
      orderAdditionalFields: {
        currency: "USD",
        customerId: "7",
        customerNote: "Hi",
        parentId: "2",
        paymentMethodId: "bacs",
        paymentMethodTitle: "Bank",
        setPaid: true,
        status: "processing",
        transactionID: "tx1",
      },
      billing: {
        firstName: "Ada",
        lastName: "L",
        address_1: "1 Road",
        postcode: "N1",
        email: "a@b.co",
      },
      shipping: { firstName: "Ada", country: "GB" },
      couponLines: [{ code: "SAVE", metadata: [{ key: "a", value: "b" }] }],
      feeLines: [{ name: "Fee", taxClass: "", taxStatus: "none", total: "2" }],
      lineItems: [
        {
          name: "Shirt",
          productId: 5,
          variationId: 6,
          quantity: 2,
          taxClass: "s",
          subtotal: "10",
          total: "9",
        },
      ],
      shippingLines: [{ methodTitle: "Flat", methodId: "flat_rate", total: "5" }],
      metadata: [{ key: "k", value: "v" }],
    });
    assert.equal(request.call.method, "POST");
    assert.equal(request.call.path, "/orders");
    assert.deepEqual(request.call.body, {
      currency: "USD",
      customer_id: 7,
      customer_note: "Hi",
      parent_id: 2,
      payment_method: "bacs",
      payment_method_title: "Bank",
      set_paid: true,
      status: "processing",
      transaction_id: "tx1",
      billing: {
        first_name: "Ada",
        last_name: "L",
        address_1: "1 Road",
        postcode: "N1",
        email: "a@b.co",
      },
      shipping: { first_name: "Ada", country: "GB" },
      coupon_lines: [{ code: "SAVE", meta_data: [{ key: "a", value: "b" }] }],
      fee_lines: [{ name: "Fee", tax_class: "", tax_status: "none", total: "2" }],
      line_items: [
        {
          name: "Shirt",
          product_id: 5,
          variation_id: 6,
          quantity: 2,
          tax_class: "s",
          subtotal: "10",
          total: "9",
        },
      ],
      shipping_lines: [{ method_title: "Flat", method_id: "flat_rate", total: "5" }],
      meta_data: [{ key: "k", value: "v" }],
    });
  });

  it("create with no fields sends an empty body", () => {
    const request = build({ resource: "order", operation: "create" });
    assert.deepEqual(request.call.body, {});
  });

  it("update", () => {
    const request = build({
      resource: "order",
      operation: "update",
      orderId: "88",
      orderUpdateFields: { status: "completed", transactionID: "t2", customerId: "0" },
      lineItems: [{ productId: 5, quantity: 1 }],
    });
    assert.equal(request.call.method, "PUT");
    assert.equal(request.call.path, "/orders/88");
    assert.deepEqual(request.call.body, {
      status: "completed",
      transaction_id: "t2",
      customer_id: 0,
      line_items: [{ product_id: 5, quantity: 1 }],
    });
  });

  it("get and delete", () => {
    assert.deepEqual(build({ resource: "order", operation: "get", orderId: "88" }).call, {
      method: "GET",
      path: "/orders/88",
    });
    assert.deepEqual(build({ resource: "order", operation: "delete", orderId: "88" }).call, {
      method: "DELETE",
      path: "/orders/88",
      query: { force: true },
    });
    assert.throws(() => build({ resource: "order", operation: "get" }), /needs "orderId"/);
  });

  it("get many with options", () => {
    const request = build({
      resource: "order",
      operation: "getAll",
      orderOptions: {
        after: "2025-01-01T00:00:00",
        before: "2026-01-01T00:00:00",
        customer: "7",
        decimalPoints: 3,
        product: "5",
        order: "desc",
        orderBy: "id",
        search: "x",
        status: "any",
      },
    });
    assert.equal(request.list, true);
    assert.deepEqual(request.call, {
      method: "GET",
      path: "/orders",
      query: {
        after: "2025-01-01T00:00:00",
        before: "2026-01-01T00:00:00",
        customer: 7,
        dp: 3,
        product: 5,
        order: "desc",
        orderby: "id",
        search: "x",
        status: "any",
      },
    });
  });
});

describe("woocommerce node run", () => {
  it("runs a get and returns the object", async () => {
    const calls = mockFetch([{ body: { id: 88, status: "processing" } }]);
    const result = await run({ resource: "order", operation: "get", orderId: "88" });
    assert.deepEqual(result, { port: "out", data: { id: 88, status: "processing" } });
    assert.equal(urlOf(calls[0]).pathname, "/wp-json/wc/v3/orders/88");
  });

  it("returns a list with a limit", async () => {
    const calls = mockFetch([{ body: [{ id: 1 }, { id: 2 }, { id: 3 }] }]);
    const result = await run({ resource: "customer", operation: "getAll", limit: 2 });
    assert.deepEqual(result, { port: "out", data: [{ id: 1 }, { id: 2 }] });
    assert.equal(urlOf(calls[0]).searchParams.get("per_page"), "2");
  });

  it("returns all items", async () => {
    mockFetch([
      { body: Array.from({ length: 100 }, (_, id) => ({ id })) },
      { body: [{ id: 100 }] },
    ]);
    const result = (await run({ resource: "product", operation: "getAll", returnAll: true })) as {
      data: unknown[];
    };
    assert.equal(result.data.length, 101);
  });

  it("sends a delete", async () => {
    const calls = mockFetch([{ body: { id: 5 } }]);
    await run({ resource: "product", operation: "delete", productId: "5" });
    assert.equal(calls[0]?.init.method, "DELETE");
    assert.equal(urlOf(calls[0]).searchParams.get("force"), "true");
  });
});

describe("woocommerce credential", () => {
  const type = credentialTypes[0];

  it("hides the key and the secret", () => {
    assert.deepEqual(type?.secretFields, ["consumerKey", "consumerSecret"]);
    assert.equal(
      type?.fields.safeParse({ consumerKey: KEY, consumerSecret: SECRET, url: "https://a.b" })
        .success,
      true,
    );
    assert.equal(
      type?.fields.safeParse({
        consumerKey: KEY,
        consumerSecret: SECRET,
        url: "https://a.b",
        includeCredentialsInQuery: "true",
      }).success,
      true,
    );
  });

  it("tests with the categories call", async () => {
    const calls = mockFetch([{ body: [] }]);
    await type?.test?.(credential);
    assert.equal(urlOf(calls[0]).pathname, "/wp-json/wc/v3/products/categories");
    assert.equal(calls[0]?.init.method, "GET");
  });

  it("fails the test when WooCommerce says no", async () => {
    mockFetch([{ status: 401, body: { code: "x", message: "Invalid signature" } }]);
    await assert.rejects(type?.test?.(credential) ?? Promise.resolve(), /Invalid signature/);
  });
});

describe("woocommerce trigger", () => {
  const secret = "saved-secret";
  const config = triggerConfig.parse({ event: "order.created" });
  const raw = JSON.stringify({ id: 88, status: "pending" });
  const headers = (extra: Record<string, string> = {}) => ({
    "x-wc-webhook-id": "9",
    "x-wc-webhook-topic": "order.created",
    "x-wc-webhook-signature": wooSignature(secret, raw),
    ...extra,
  });

  it("has all events of the reference node", () => {
    assert.equal(EVENTS.length, 12);
    for (const resource of ["coupon", "customer", "order", "product"]) {
      for (const action of ["created", "deleted", "updated"]) {
        assert.ok((EVENTS as readonly string[]).includes(`${resource}.${action}`));
      }
    }
  });

  it("makes a base64 HMAC-SHA256 signature", () => {
    // From an independent calculation: openssl dgst -sha256 -hmac key -binary | base64.
    assert.equal(
      wooSignature("key", "The quick brown fox"),
      "ID0eXO3S0Y+MWjvv8L2cHry5cJffyyiMRrAMkif94sA=",
    );
    assert.match(wooSignature(secret, raw), /^[A-Za-z0-9+/]{43}=$/);
    assert.equal(verifyWooSignature(secret, raw, wooSignature(secret, raw)), true);
    assert.equal(verifyWooSignature(secret, raw, wooSignature("other", raw)), false);
    assert.equal(verifyWooSignature(secret, raw, undefined), false);
    assert.equal(verifyWooSignature(secret, raw, "short"), false);
  });

  it("accepts a signed event", () => {
    const verdict = checkWooEvent(config, secret, {
      method: "POST",
      headers: headers(),
      body: JSON.parse(raw),
      rawBody: raw,
    });
    assert.deepEqual(verdict, { verdict: "accept", input: { id: 88, status: "pending" } });
  });

  it("reads the headers without case", () => {
    const verdict = checkWooEvent(config, secret, {
      method: "POST",
      headers: {
        "X-WC-Webhook-ID": "9",
        "X-WC-Webhook-Signature": wooSignature(secret, raw),
      },
      body: undefined,
      rawBody: raw,
    });
    assert.equal(verdict.verdict, "accept");
  });

  it("rejects a wrong or missing signature", () => {
    const wrong = checkWooEvent(config, secret, {
      method: "POST",
      headers: headers({ "x-wc-webhook-signature": wooSignature("other", raw) }),
      body: JSON.parse(raw),
      rawBody: raw,
    });
    assert.deepEqual(wrong, { verdict: "forbidden", status: 401 });
    const missing = checkWooEvent(config, secret, {
      method: "POST",
      headers: { "x-wc-webhook-id": "9" },
      body: JSON.parse(raw),
      rawBody: raw,
    });
    assert.deepEqual(missing, { verdict: "forbidden", status: 401 });
    const changed = checkWooEvent(config, secret, {
      method: "POST",
      headers: headers(),
      body: {},
      rawBody: `${raw} `,
    });
    assert.deepEqual(changed, { verdict: "forbidden", status: 401 });
  });

  it("answers the ping of a new webhook with 200 and no run", () => {
    const verdict = checkWooEvent(config, secret, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: { webhook_id: "9" },
      rawBody: "webhook_id=9",
    });
    assert.equal(verdict.verdict, "ignore");
    assert.deepEqual(verdict.verdict === "ignore" ? verdict.response : null, {
      status: 200,
      body: { ok: true },
    });
  });

  it("ignores another topic and a GET", () => {
    const other = checkWooEvent(config, secret, {
      method: "POST",
      headers: headers({ "x-wc-webhook-topic": "order.deleted" }),
      body: JSON.parse(raw),
      rawBody: raw,
    });
    assert.equal(other.verdict, "ignore");
    assert.equal(
      checkWooEvent(config, secret, { method: "GET", headers: {}, body: null }).verdict,
      "ignore",
    );
  });

  it("checks the signature in receive with the credential", async () => {
    const definition = def("trigger.woocommerce");
    const request = {
      method: "POST",
      headers: headers(),
      query: {},
      body: JSON.parse(raw),
      rawBody: raw,
    };
    const context = {
      config: { event: "order.created" },
      credential,
      state: { webhookId: 9, secret },
      request,
    } as never;
    const ok = await definition.webhook?.receive(context);
    assert.equal(ok?.verdict, "accept");
    const noSecret = await definition.webhook?.receive({
      ...(context as object),
      state: null,
    } as never);
    assert.deepEqual(noSecret, { verdict: "forbidden", status: 401 });
  });

  const context = (state?: unknown): WebhookContext =>
    ({
      config: { event: "product.updated" },
      credential,
      url: "https://zerodot.example/hooks/abc",
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
      state,
      signal,
    }) as WebhookContext;

  it("activate removes old webhooks and registers a new one with the secret", async () => {
    const calls = mockFetch([
      {
        body: [
          { id: 1, delivery_url: "https://zerodot.example/hooks/abc", topic: "product.updated" },
          { id: 2, delivery_url: "https://zerodot.example/hooks/abc", topic: "order.created" },
          { id: 3, delivery_url: "https://other.example/x", topic: "product.updated" },
        ],
      },
      { body: { id: 1 } },
      { body: { id: 77 } },
    ]);
    const state = await def("trigger.woocommerce").webhook?.activate?.(context());
    const saved = state as { webhookId: number; secret: string };
    assert.equal(saved.webhookId, 77);
    assert.match(saved.secret, /^[0-9a-f]{64}$/);
    assert.equal(calls.length, 3);
    assert.equal(urlOf(calls[0]).pathname, "/wp-json/wc/v3/webhooks");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(calls[1]?.init.method, "DELETE");
    assert.equal(urlOf(calls[1]).pathname, "/wp-json/wc/v3/webhooks/1");
    assert.equal(urlOf(calls[1]).searchParams.get("force"), "true");
    assert.equal(calls[2]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[2]), {
      delivery_url: "https://zerodot.example/hooks/abc",
      topic: "product.updated",
      secret: saved.secret,
    });
  });

  it("activate fails when WooCommerce gives no ID", async () => {
    mockFetch([{ body: [] }, { body: {} }]);
    await assert.rejects(
      def("trigger.woocommerce").webhook?.activate?.(context()) ?? Promise.resolve(),
      /ID of the webhook/,
    );
  });

  it("deactivate deletes the saved webhook and accepts a 404", async () => {
    const calls = mockFetch([
      {
        status: 404,
        body: { code: "woocommerce_rest_webhook_invalid_id", message: "Invalid ID." },
      },
    ]);
    const state = await def("trigger.woocommerce").webhook?.deactivate?.(
      context({ webhookId: 77, secret }),
    );
    assert.equal(state, null);
    assert.equal(calls[0]?.init.method, "DELETE");
    assert.equal(urlOf(calls[0]).pathname, "/wp-json/wc/v3/webhooks/77");
  });

  it("deactivate without state removes the webhook by address", async () => {
    const calls = mockFetch([
      {
        body: [
          { id: 5, delivery_url: "https://zerodot.example/hooks/abc", topic: "product.updated" },
        ],
      },
      { body: { id: 5 } },
    ]);
    await def("trigger.woocommerce").webhook?.deactivate?.(context(null));
    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[1]).pathname, "/wp-json/wc/v3/webhooks/5");
  });

  it("passes the body through as the output", () => {
    const definition = def("trigger.woocommerce");
    const result = definition.run({ input: { id: 1 } } as never);
    assert.deepEqual(result, { port: "out", data: { id: 1 } });
  });
});

describe("woocommerce webhook cleanup", () => {
  it("reads all pages first, then deletes the matching webhooks", async () => {
    const url = "https://zerodot.example/hooks/abc";
    const filler = Array.from({ length: 100 }, (_, at) => ({
      id: 1000 + at,
      delivery_url: "https://other.example/x",
      topic: "order.created",
    }));
    const calls = mockFetch([
      { body: [{ id: 1, delivery_url: url, topic: "order.created" }, ...filler.slice(1)] },
      { body: [{ id: 2, delivery_url: url, topic: "order.created" }] },
      { body: {} },
      { body: {} },
    ]);
    const definition = def("trigger.woocommerce");
    await definition.webhook?.deactivate?.({
      config: { event: "order.created" },
      credential,
      url,
      state: null,
      signal,
    } as unknown as WebhookContext);
    assert.deepEqual(
      calls.map((call) => call.init.method),
      ["GET", "GET", "DELETE", "DELETE"],
    );
    assert.equal(urlOf(calls[1]).searchParams.get("page"), "2");
    assert.equal(urlOf(calls[2]).pathname, "/wp-json/wc/v3/webhooks/1");
    assert.equal(urlOf(calls[3]).pathname, "/wp-json/wc/v3/webhooks/2");
  });

  it("makes a new random secret for each activation", async () => {
    mockFetch([{ body: [] }, { body: { id: 1 } }, { body: [] }, { body: { id: 2 } }]);
    const activate = def("trigger.woocommerce").webhook?.activate;
    const ctx = {
      config: { event: "order.created" },
      credential,
      url: "https://zerodot.example/hooks/abc",
      signal,
    } as unknown as WebhookContext;
    const a = (await activate?.(ctx)) as { secret: string };
    const b = (await activate?.(ctx)) as { secret: string };
    assert.notEqual(a.secret, b.secret);
  });
});

describe("woocommerce load options", () => {
  const ctx = (extra: Record<string, unknown> = {}) =>
    ({ config: {}, credential, signal, ...extra }) as never;
  const loader = (name: "categories" | "tags") => {
    const found = def("woocommerce.api").loadOptions?.[name];
    if (!found) throw new Error(`no loader ${name}`);
    return found;
  };

  it("has no problems in the options fields of the nodes", () => {
    for (const node of nodes) assert.deepEqual(loadOptionsProblems(node), []);
  });

  it("loads the categories with name and ID", async () => {
    const calls = mockFetch([
      {
        body: [
          { id: 12, name: "Shirts" },
          { id: 15, name: "Hats" },
        ],
      },
    ]);
    const result = await loader("categories")(ctx());
    assert.deepEqual(result, {
      options: [
        { label: "Shirts", value: "12" },
        { label: "Hats", value: "15" },
      ],
      nextCursor: null,
    });
    assert.equal(urlOf(calls[0]).pathname, "/wp-json/wc/v3/products/categories");
    assert.equal(urlOf(calls[0]).searchParams.get("per_page"), "100");
    assert.equal(urlOf(calls[0]).searchParams.get("page"), "1");
    assert.equal(urlOf(calls[0]).searchParams.has("search"), false);
  });

  it("loads the tags with search and the next page", async () => {
    const full = Array.from({ length: 100 }, (_, at) => ({ id: at + 1, name: `T${at}` }));
    const calls = mockFetch([{ body: full }]);
    const result = (await loader("tags")(ctx({ search: " sale ", cursor: "2" }))) as {
      options: unknown[];
      nextCursor: string | null;
    };
    assert.equal(result.options.length, 100);
    assert.equal(result.nextCursor, "3");
    assert.equal(urlOf(calls[0]).pathname, "/wp-json/wc/v3/products/tags");
    assert.equal(urlOf(calls[0]).searchParams.get("page"), "2");
    assert.equal(urlOf(calls[0]).searchParams.get("search"), "sale");
  });

  it("needs a credential", async () => {
    await assert.rejects(
      Promise.resolve(loader("tags")(ctx({ credential: null }))),
      /WooCommerce credential/,
    );
  });

  it("takes a list or old text with commas in the nested fields", () => {
    const list = build({
      resource: "product",
      operation: "create",
      name: "A",
      productAdditionalFields: { categories: ["12", "15"], tags: ["3"] },
    });
    assert.deepEqual(list.call.body, {
      name: "A",
      categories: [{ id: 12 }, { id: 15 }],
      tags: [{ id: 3 }],
    });
    const old = build({
      resource: "product",
      operation: "update",
      productId: "5",
      productUpdateFields: { categories: "99, 98", tags: "7" },
    });
    assert.deepEqual(old.call.body, { categories: [{ id: 99 }, { id: 98 }], tags: [{ id: 7 }] });
    const query = build({
      resource: "product",
      operation: "getAll",
      productOptions: { category: "12", tag: "3" },
    });
    assert.deepEqual(query.call.query, { category: "12", tag: "3" });
  });

  it("has the loader meta on the nested fields, and no top-level duplicates", () => {
    const schema = z.toJSONSchema(woocommerceConfig, { io: "input", unrepresentable: "any" });
    const props = schema.properties as Record<string, Record<string, unknown>>;
    for (const key of ["categories", "tags", "category", "tag"]) assert.equal(key in props, false);
    const loaders = new Set(Object.keys(def("woocommerce.api").loadOptions ?? {}));
    const nested: Record<string, string> = {};
    const walk = (node: unknown, path: string[]) => {
      if (typeof node !== "object" || node === null) return;
      const meta = node as { loadOptions?: unknown; properties?: Record<string, unknown> };
      if (typeof meta.loadOptions === "string") {
        assert.ok(loaders.has(meta.loadOptions), path.join("."));
        nested[path.join(".")] = meta.loadOptions;
      }
      for (const [key, child] of Object.entries(meta.properties ?? {})) walk(child, [...path, key]);
    };
    walk(schema, []);
    assert.deepEqual(nested, {
      "productAdditionalFields.categories": "categories",
      "productAdditionalFields.tags": "tags",
      "productUpdateFields.categories": "categories",
      "productUpdateFields.tags": "tags",
      "productOptions.category": "categories",
      "productOptions.tag": "tags",
    });
  });
});
