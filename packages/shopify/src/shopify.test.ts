// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { loadOptionsProblems, type NodeDefinition, type OAuth2Config } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  API_VERSION,
  callShopify,
  callShopifyList,
  nextPageInfo,
  ShopifyError,
  shopifyAccess,
  shopOf,
} from "./api";
import { shopifyConfig } from "./config";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";
import { checkShopifyEvent, shopifySignature, TOPICS, triggerConfig } from "./trigger";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
type Cred = { type: string; data: Record<string, unknown> };
const tokenCredential: Cred = {
  type: "shopify.accessToken",
  data: { shopSubdomain: "my-shop", accessToken: "tok", appSecretKey: "app-secret" },
};
const keyCredential: Cred = {
  type: "shopify.apiKey",
  data: { shopSubdomain: "my-shop", apiKey: "key", password: "pw", sharedSecret: "shared" },
};
const oauthCredential: Cred = {
  type: "shopify.oauth2",
  data: {
    shopSubdomain: "my-shop",
    clientId: "id",
    clientSecret: "client-secret",
    accessToken: "ot",
  },
};
const access = shopifyAccess(tokenCredential);
const BASE = `https://my-shop.myshopify.com/admin/api/${API_VERSION}`;

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; headers?: Record<string, string> };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    return new Response(JSON.stringify(answer.body ?? {}), {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));

const run = async (config: Record<string, unknown>, credential: Cred = tokenCredential) => {
  const definition = def("shopify.api");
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

const build = (config: Record<string, unknown>) => buildRequest(shopifyConfig.parse(config));

afterEach(() => mock.restoreAll());

describe("shopify access", () => {
  it("cleans the shop name and blocks a bad host", () => {
    assert.equal(shopOf("My-Shop.myshopify.com"), "my-shop");
    assert.equal(shopOf("https://my-shop.myshopify.com/"), "my-shop");
    assert.throws(() => shopOf("evil.com/x"), /shopSubdomain/);
    assert.throws(() => shopOf(""), /shopSubdomain/);
  });

  it("makes the headers for each credential type", () => {
    assert.deepEqual(access.headers, { "x-shopify-access-token": "tok" });
    assert.equal(access.secret, "app-secret");
    const key = shopifyAccess(keyCredential);
    assert.equal(key.headers.authorization, `Basic ${Buffer.from("key:pw").toString("base64")}`);
    assert.equal(key.secret, "shared");
    const oauth = shopifyAccess(oauthCredential);
    assert.deepEqual(oauth.headers, { "x-shopify-access-token": "ot" });
    assert.equal(oauth.secret, "client-secret");
  });

  it("needs a Shopify credential with a token", () => {
    assert.throws(() => shopifyAccess(null), /Shopify credential/);
    assert.throws(() => shopifyAccess({ type: "http.bearer", data: {} }), /Shopify credential/);
    assert.throws(
      () => shopifyAccess({ type: "shopify.accessToken", data: { shopSubdomain: "a" } }),
      /no "accessToken"/,
    );
    assert.throws(
      () => shopifyAccess({ type: "shopify.oauth2", data: { shopSubdomain: "a" } }),
      /not connected/,
    );
    assert.throws(
      () => shopifyAccess({ type: "shopify.apiKey", data: { shopSubdomain: "a", apiKey: "k" } }),
      /apiKey/,
    );
  });
});

describe("buildRequest: order", () => {
  it("create", () => {
    const request = build({
      resource: "order",
      operation: "create",
      lineItems: [
        { productId: "11", variantId: "22", title: "Cap", grams: "100", quantity: 2, price: "9.5" },
      ],
      orderAdditionalFields: {
        email: "a@b.co",
        fulfillmentStatus: "partial",
        inventoryBehaviour: "decrementObeyingPolicy",
        locationId: "5",
        note: "hi",
        sendReceipt: true,
        sendFulfillmentReceipt: true,
        sourceName: "web",
        tags: "a,b",
        test: true,
        billingAddressUi: { firstName: "Ada", address1: "1 Main", zip: "123" },
        shippingAddressUi: { lastName: "Lovelace", city: "London" },
        discountCodesUi: [{ code: "X", amount: "5", type: "fixedAmount" }],
      },
    });
    assert.equal(request.call.method, "POST");
    assert.equal(request.call.path, "/orders.json");
    assert.equal(request.resultKey, "order");
    assert.deepEqual(request.call.body, {
      order: {
        line_items: [
          { product_id: 11, variant_id: 22, title: "Cap", grams: "100", quantity: 2, price: "9.5" },
        ],
        fulfillment_status: "partial",
        inventory_behaviour: "decrement_obeying_policy",
        send_fulfillment_receipt: true,
        send_receipt: true,
        test: true,
        discount_codes: [{ code: "X", amount: "5", type: "fixed_amount" }],
        billing_address: { first_name: "Ada", address1: "1 Main", zip: "123" },
        email: "a@b.co",
        location_id: 5,
        note: "hi",
        source_name: "web",
        tags: "a,b",
        shipping_address: { last_name: "Lovelace", city: "London" },
      },
    });
  });

  it("create sends no test flag by default, and a null fulfillment status", () => {
    const request = build({
      resource: "order",
      operation: "create",
      lineItems: [{ variantId: "1" }],
      orderAdditionalFields: { fulfillmentStatus: "null" },
    });
    const order = (request.call.body as { order: Record<string, unknown> }).order;
    assert.equal("test" in order, false);
    assert.equal(order.fulfillment_status, null);
  });

  it("create needs a line item", () => {
    assert.throws(() => build({ resource: "order", operation: "create" }), /line item/);
  });

  it("delete", () => {
    const request = build({ resource: "order", operation: "delete", orderId: "123" });
    assert.equal(request.call.method, "DELETE");
    assert.equal(request.call.path, "/orders/123.json");
    assert.equal(request.empty, true);
  });

  it("get", () => {
    const request = build({
      resource: "order",
      operation: "get",
      orderId: "123",
      orderGetOptions: { fields: "id,name" },
    });
    assert.equal(request.call.method, "GET");
    assert.equal(request.call.path, "/orders/123.json");
    assert.deepEqual(request.call.query, { fields: "id,name" });
    assert.equal(request.resultKey, "order");
  });

  it("get many", () => {
    const request = build({
      resource: "order",
      operation: "getAll",
      orderGetAllOptions: {
        fields: "id",
        attributionAppId: "current",
        createdAtMin: "2025-01-01T00:00:00Z",
        createdAtMax: "2025-02-01T00:00:00Z",
        updatedAtMin: "u1",
        updatedAtMax: "u2",
        processedAtMin: "p1",
        processedAtMax: "p2",
        sinceId: "9",
        ids: "1,2",
        status: "any",
        financialStatus: "partiallyPaid",
        fulfillmentStatus: "unshipped",
      },
    });
    assert.equal(request.call.path, "/orders.json");
    assert.equal(request.itemsKey, "orders");
    assert.deepEqual(request.call.query, {
      fields: "id",
      attribution_app_id: "current",
      created_at_min: "2025-01-01T00:00:00Z",
      created_at_max: "2025-02-01T00:00:00Z",
      updated_at_max: "u2",
      updated_at_min: "u1",
      processed_at_min: "p1",
      processed_at_max: "p2",
      since_id: "9",
      ids: "1,2",
      status: "any",
      financial_status: "partially_paid",
      fulfillment_status: "unshipped",
    });
  });

  it("update", () => {
    const request = build({
      resource: "order",
      operation: "update",
      orderId: "7",
      orderUpdateFields: {
        email: "x@y.co",
        note: "n",
        tags: "t",
        locationId: "3",
        sourceName: "s",
        shippingAddressUi: { city: "Paris", phone: "1" },
      },
    });
    assert.equal(request.call.method, "PUT");
    assert.equal(request.call.path, "/orders/7.json");
    assert.deepEqual(request.call.body, {
      order: {
        email: "x@y.co",
        location_id: 3,
        note: "n",
        source_name: "s",
        tags: "t",
        shipping_address: { city: "Paris", phone: "1" },
      },
    });
  });

  it("blocks a bad ID", () => {
    assert.throws(
      () => build({ resource: "order", operation: "get", orderId: "1/../x" }),
      /not a valid ID/,
    );
    assert.throws(() => build({ resource: "order", operation: "get" }), /needs "orderId"/);
  });
});

describe("buildRequest: product", () => {
  it("create", () => {
    const request = build({
      resource: "product",
      operation: "create",
      title: "Shirt",
      productAdditionalFields: {
        body_html: "<b>x</b>",
        handle: "shirt",
        product_type: "Clothes",
        published_scope: "web",
        tags: "a,b",
        template_suffix: "alt",
        vendor: "Acme",
        published_at: "2025-01-01T00:00:00Z",
        images: [{ src: "https://x.test/a.png", position: 1, variant_ids: [1, 2] }],
        productOptions: [{ name: "Size", value: "S, M" }],
      },
    });
    assert.equal(request.call.method, "POST");
    assert.equal(request.call.path, "/products.json");
    assert.equal(request.resultKey, "product");
    assert.deepEqual(request.call.body, {
      product: {
        body_html: "<b>x</b>",
        handle: "shirt",
        product_type: "Clothes",
        published_scope: "web",
        tags: "a,b",
        template_suffix: "alt",
        vendor: "Acme",
        published_at: "2025-01-01T00:00:00Z",
        images: [{ src: "https://x.test/a.png", position: 1, variant_ids: [1, 2] }],
        options: [{ name: "Size", values: ["S", "M"] }],
        title: "Shirt",
      },
    });
  });

  it("create needs a title", () => {
    assert.throws(() => build({ resource: "product", operation: "create" }), /needs "title"/);
  });

  it("delete", () => {
    const request = build({ resource: "product", operation: "delete", productId: "5" });
    assert.equal(request.call.method, "DELETE");
    assert.equal(request.call.path, "/products/5.json");
    assert.equal(request.empty, true);
  });

  it("get", () => {
    const request = build({
      resource: "product",
      operation: "get",
      productId: "5",
      productGetFields: { fields: "id,title" },
    });
    assert.equal(request.call.path, "/products/5.json");
    assert.deepEqual(request.call.query, { fields: "id,title" });
    assert.equal(request.resultKey, "product");
  });

  it("get many", () => {
    const request = build({
      resource: "product",
      operation: "getAll",
      productGetAllFields: {
        collection_id: "1",
        handle: "h",
        ids: "1,2",
        published_status: "published",
        title: "T",
        vendor: "V",
        product_type: "P",
        presentment_currencies: "USD",
        created_at_min: "a",
        updated_at_max: "b",
      },
    });
    assert.equal(request.call.path, "/products.json");
    assert.equal(request.itemsKey, "products");
    assert.deepEqual(request.call.query, {
      collection_id: "1",
      handle: "h",
      ids: "1,2",
      published_status: "published",
      title: "T",
      vendor: "V",
      product_type: "P",
      presentment_currencies: "USD",
      created_at_min: "a",
      updated_at_max: "b",
    });
  });

  it("update", () => {
    const request = build({
      resource: "product",
      operation: "update",
      productId: "5",
      productUpdateFields: {
        title: "New",
        vendor: "V",
        productOptions: [{ name: "Color", value: "Red" }],
      },
    });
    assert.equal(request.call.method, "PUT");
    assert.equal(request.call.path, "/products/5.json");
    assert.deepEqual(request.call.body, {
      product: { title: "New", vendor: "V", options: [{ name: "Color", values: ["Red"] }] },
    });
  });
});

describe("config", () => {
  it("rejects an operation that the resource does not have", () => {
    assert.throws(() => shopifyConfig.parse({ resource: "order", operation: "nope" }));
  });

  it("has one action for each resource and operation", () => {
    const actions = def("shopify.api").actions ?? [];
    assert.equal(actions.length, 10);
    for (const action of actions) assert.doesNotThrow(() => shopifyConfig.parse(action.config));
  });
});

describe("calls and pagination", () => {
  it("sends the headers, the version, and the query", async () => {
    const calls = mockFetch([{ body: { order: { id: 1 } } }]);
    await callShopify(
      access,
      { method: "GET", path: "/orders/1.json", query: { fields: "id", empty: "" } },
      options,
    );
    assert.equal(calls[0]?.url, `${BASE}/orders/1.json?fields=id`);
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers["x-shopify-access-token"], "tok");
  });

  it("explains an error", async () => {
    mockFetch([{ status: 404, body: { errors: "Not Found" } }]);
    await assert.rejects(
      callShopify(access, { method: "GET", path: "/orders/1.json" }, options),
      (error: unknown) =>
        error instanceof ShopifyError && error.status === 404 && /Not Found/.test(error.message),
    );
    mockFetch([{ status: 422, body: { errors: { title: ["is bad"] } } }]);
    await assert.rejects(
      callShopify(access, { method: "POST", path: "/products.json", body: {} }, options),
      /title: is bad/,
    );
  });

  it("reports a rate limit with the wait time", async () => {
    mockFetch([{ status: 429, headers: { "retry-after": "2.0" }, body: {} }]);
    await assert.rejects(
      callShopify(access, { method: "GET", path: "/orders.json" }, options),
      /Try again in 2 seconds/,
    );
  });

  it("reads the next page_info from the Link header", () => {
    const header = `<${BASE}/products.json?page_info=abc&limit=2>; rel="previous", <${BASE}/products.json?page_info=def&limit=2>; rel="next"`;
    assert.equal(nextPageInfo(header), "def");
    assert.equal(nextPageInfo(`<${BASE}/x?page_info=abc>; rel="previous"`), null);
    assert.equal(nextPageInfo(null), null);
  });

  it("follows the pages and keeps only limit, fields, and page_info", async () => {
    const next = `<${BASE}/products.json?page_info=p2&limit=250>; rel="next"`;
    const calls = mockFetch([
      { body: { products: [{ id: 1 }, { id: 2 }] }, headers: { link: next } },
      { body: { products: [{ id: 3 }] } },
    ]);
    const items = await callShopifyList(
      access,
      { method: "GET", path: "/products.json", query: { fields: "id", title: "T" } },
      "products",
      null,
      options,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }, { id: 3 }]);
    assert.equal(calls.length, 2);
    const first = new URL(calls[0]?.url ?? "");
    assert.equal(first.searchParams.get("limit"), "250");
    assert.equal(first.searchParams.get("title"), "T");
    const second = new URL(calls[1]?.url ?? "");
    assert.equal(second.searchParams.get("page_info"), "p2");
    assert.equal(second.searchParams.get("fields"), "id");
    assert.equal(second.searchParams.get("title"), null);
    assert.ok(second.origin === "https://my-shop.myshopify.com");
  });

  it("stops at the limit", async () => {
    const calls = mockFetch([
      {
        body: { orders: [{ id: 1 }, { id: 2 }, { id: 3 }] },
        headers: { link: `<${BASE}/orders.json?page_info=n>; rel="next"` },
      },
    ]);
    const items = await callShopifyList(
      access,
      { method: "GET", path: "/orders.json" },
      "orders",
      2,
      options,
    );
    assert.equal(items.length, 2);
    assert.equal(calls.length, 1);
    assert.equal(new URL(calls[0]?.url ?? "").searchParams.get("limit"), "2");
  });
});

describe("shopify.api run", () => {
  it("unwraps the order", async () => {
    mockFetch([{ body: { order: { id: 1, name: "#1" } } }]);
    const result = await run({ resource: "order", operation: "get", orderId: "1" });
    assert.deepEqual(result, { port: "out", data: { id: 1, name: "#1" } });
  });

  it("gives success for a delete", async () => {
    const calls = mockFetch([{ body: {} }]);
    const result = await run({ resource: "product", operation: "delete", productId: "9" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
    assert.equal(calls[0]?.init.method, "DELETE");
  });

  it("returns a limited list", async () => {
    const calls = mockFetch([{ body: { products: [{ id: 1 }, { id: 2 }] } }]);
    const result = await run({
      resource: "product",
      operation: "getAll",
      limit: 2,
      productGetAllFields: { vendor: "Acme" },
    });
    assert.deepEqual(result, { port: "out", data: [{ id: 1 }, { id: 2 }] });
    assert.equal(calls[0]?.url, `${BASE}/products.json?vendor=Acme&limit=2`);
  });

  it("works with the API key credential", async () => {
    const calls = mockFetch([{ body: { product: { id: 3 } } }]);
    await run(
      { authentication: "apiKey", resource: "product", operation: "get", productId: "3" },
      keyCredential,
    );
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.match(headers.authorization ?? "", /^Basic /);
  });

  it("sends the create body", async () => {
    const calls = mockFetch([{ body: { product: { id: 4 } } }]);
    await run({ resource: "product", operation: "create", title: "Hat" });
    assert.equal(calls[0]?.url, `${BASE}/products.json`);
    assert.deepEqual(bodyOf(calls[0]), { product: { title: "Hat" } });
  });

  it("picks the credential type from the Authentication field", () => {
    const definition = def("shopify.api");
    assert.deepEqual(definition.credentialTypes, [
      "shopify.accessToken",
      "shopify.apiKey",
      "shopify.oauth2",
    ]);
    assert.deepEqual(definition.credentialRules?.["shopify.oauth2"], {
      showWhen: { authentication: ["oAuth2"] },
    });
    assert.deepEqual(def("trigger.shopify").credentialRules, definition.credentialRules);
  });
});

describe("credentials", () => {
  const typeOf = (type: string) => {
    const found = credentialTypes.find((entry) => entry.type === type);
    if (!found) throw new Error(`no credential ${type}`);
    return found;
  };

  const testOf = (type: string) => {
    const test = typeOf(type).test;
    if (!test) throw new Error(`no test for ${type}`);
    return test;
  };

  it("has the three types", () => {
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["shopify.accessToken", "shopify.apiKey", "shopify.oauth2"],
    );
    assert.deepEqual(typeOf("shopify.accessToken").secretFields, ["accessToken", "appSecretKey"]);
  });

  it("tests a credential with a call to the products", async () => {
    const calls = mockFetch([{ body: { products: [] } }]);
    await testOf("shopify.accessToken")(tokenCredential);
    assert.equal(calls[0]?.url, `${BASE}/products.json?limit=1`);
    mockFetch([{ status: 401, body: { errors: "[API] Invalid API key or access token" } }]);
    await assert.rejects(testOf("shopify.apiKey")(keyCredential), /Invalid API key/);
  });

  it("builds the OAuth2 endpoints from the shop", () => {
    const resolver = typeOf("shopify.oauth2").oauth2;
    assert.equal(typeof resolver, "function");
    const config = (resolver as (data: Record<string, unknown>) => OAuth2Config | null)({
      shopSubdomain: "my-shop",
    });
    assert.deepEqual(config, {
      authUrl: "https://my-shop.myshopify.com/admin/oauth/authorize",
      tokenUrl: "https://my-shop.myshopify.com/admin/oauth/access_token",
      scopes: ["write_orders", "read_orders", "write_products", "read_products"],
      authQuery: { access_mode: "value" },
      authentication: "body",
    });
    const resolve = resolver as (data: Record<string, unknown>) => OAuth2Config | null;
    assert.equal(resolve({ shopSubdomain: "evil.com/x" }), null);
    assert.deepEqual(resolve({ shopSubdomain: "a", scope: "read_orders read_products" })?.scopes, [
      "read_orders",
      "read_products",
    ]);
  });
});

describe("trigger.shopify", () => {
  const url = "https://zerodot.example/hooks/tok";
  const config = triggerConfig.parse({ topic: "orders/paid" });
  const payload = { id: 1, total_price: "10.00" };
  const rawBody = JSON.stringify(payload);
  const signed = (secret: string, topic = "orders/paid") => ({
    "x-shopify-topic": topic,
    "x-shopify-hmac-sha256": shopifySignature(secret, rawBody),
    "x-shopify-shop-domain": "my-shop.myshopify.com",
    "x-shopify-api-version": API_VERSION,
  });
  const hook = (name: "activate" | "deactivate") => {
    const fn = def("trigger.shopify").webhook?.[name];
    if (!fn) throw new Error(`no ${name}`);
    return fn;
  };
  const receive = (headers: Record<string, string>, credential: Cred | null = tokenCredential) =>
    def("trigger.shopify").webhook?.receive({
      config,
      credential,
      url,
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
      state: null,
      signal,
      request: { method: "POST", headers, query: {}, body: payload, rawBody },
    });

  it("has all the topics of the reference", () => {
    assert.equal(Object.keys(TOPICS).length, 59);
    assert.equal(TOPICS["orders/cancelled"], "Order Cancelled");
    assert.equal(TOPICS["app/uninstalled"], "App Uninstalled");
  });

  it("accepts a valid signature of the matching topic", async () => {
    assert.deepEqual(await receive(signed("app-secret")), { verdict: "accept", input: payload });
  });

  it("uses the secret of each credential type", async () => {
    assert.equal((await receive(signed("shared"), keyCredential))?.verdict, "accept");
    assert.equal((await receive(signed("client-secret"), oauthCredential))?.verdict, "accept");
    assert.equal((await receive(signed("shared"), tokenCredential))?.verdict, "forbidden");
  });

  it("refuses a wrong signature", async () => {
    assert.equal((await receive(signed("other")))?.verdict, "forbidden");
  });

  it("refuses a request with a missing header or no secret", async () => {
    const { "x-shopify-shop-domain": _drop, ...headers } = signed("app-secret");
    assert.equal((await receive(headers))?.verdict, "forbidden");
    const open: Cred = {
      type: "shopify.apiKey",
      data: { shopSubdomain: "my-shop", apiKey: "k", password: "p" },
    };
    assert.equal((await receive(signed(""), open))?.verdict, "forbidden");
    assert.equal((await receive(signed("app-secret"), null))?.verdict, "forbidden");
  });

  it("refuses a signed request from another shop", async () => {
    const headers = { ...signed("app-secret"), "x-shopify-shop-domain": "other.myshopify.com" };
    assert.equal((await receive(headers))?.verdict, "forbidden");
    const upper = { ...signed("app-secret"), "x-shopify-shop-domain": "MY-SHOP.myshopify.com" };
    assert.equal((await receive(upper))?.verdict, "accept");
  });

  it("ignores a signed request of another topic", async () => {
    const verdict = await receive(signed("app-secret", "orders/create"));
    assert.equal(verdict?.verdict, "ignore");
  });

  it("checks the event without the network", () => {
    const verdict = checkShopifyEvent(config, "s", {
      headers: {
        "X-Shopify-Topic": "orders/paid",
        "X-Shopify-Hmac-Sha256": shopifySignature("s", rawBody),
        "X-Shopify-Shop-Domain": "x.myshopify.com",
        "X-Shopify-Api-Version": "2026-10",
      },
      rawBody,
      body: payload,
    });
    assert.equal(verdict.verdict, "accept");
  });

  it("makes the webhook at Shopify", async () => {
    const calls = mockFetch([{ body: { webhooks: [] } }, { body: { webhook: { id: 99 } } }]);
    const state = await hook("activate")({
      config,
      credential: tokenCredential,
      url,
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
      state: null,
      signal,
    });
    assert.deepEqual(state, { webhookId: "99" });
    assert.equal(calls[0]?.url, `${BASE}/webhooks.json?topic=orders%2Fpaid`);
    assert.equal(calls[1]?.init.method, "POST");
    assert.equal(calls[1]?.url, `${BASE}/webhooks.json`);
    assert.deepEqual(bodyOf(calls[1]), {
      webhook: { topic: "orders/paid", address: url, format: "json" },
    });
  });

  it("uses a webhook that exists already", async () => {
    const calls = mockFetch([{ body: { webhooks: [{ id: 7, address: url }] } }]);
    const state = await hook("activate")({
      config,
      credential: tokenCredential,
      url,
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
      state: null,
      signal,
    });
    assert.deepEqual(state, { webhookId: "7" });
    assert.equal(calls.length, 1);
  });

  it("removes the webhook, and accepts a 404", async () => {
    const calls = mockFetch([{ status: 404, body: { errors: "Not Found" } }]);
    const state = await hook("deactivate")({
      config,
      credential: tokenCredential,
      url,
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
      state: { webhookId: "99" },
      signal,
    });
    assert.equal(state, null);
    assert.equal(calls[0]?.init.method, "DELETE");
    assert.equal(calls[0]?.url, `${BASE}/webhooks/99.json`);
  });

  it("finds the webhook by address when it has no state", async () => {
    const calls = mockFetch([{ body: { webhooks: [{ id: 5, address: url }] } }, { body: {} }]);
    await hook("deactivate")({
      config,
      credential: tokenCredential,
      url,
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
      state: null,
      signal,
    });
    assert.equal(calls[1]?.url, `${BASE}/webhooks/5.json`);
  });
});

describe("load options", () => {
  const loadLocations = async (credential: Cred | null = tokenCredential) => {
    const loader = def("shopify.api").loadOptions?.locations;
    if (!loader) throw new Error("no locations loader");
    const result = await loader({ config: {}, credential, signal });
    return Array.isArray(result) ? result : result.options;
  };

  it("has no problems", () => {
    for (const node of nodes) assert.deepEqual(loadOptionsProblems(node), []);
  });

  /** The paths of the nested fields that name a loader. */
  function loaderPaths(schema: unknown, path: string[] = []): { path: string; name: string }[] {
    if (typeof schema !== "object" || schema === null) return [];
    const node = schema as Record<string, unknown>;
    const found: { path: string; name: string }[] = [];
    if (typeof node.loadOptions === "string")
      found.push({ path: path.join("."), name: node.loadOptions });
    const props = (node.properties ?? {}) as Record<string, unknown>;
    for (const [key, child] of Object.entries(props))
      found.push(...loaderPaths(child, [...path, key]));
    if (node.items) found.push(...loaderPaths(node.items, [...path, "[]"]));
    return found;
  }

  it("names a loader on the nested fields", () => {
    const definition = def("shopify.api");
    const schema = z.toJSONSchema(definition.config, { io: "input", unrepresentable: "any" });
    const found = loaderPaths(schema);
    assert.deepEqual(
      found.sort((a, b) => a.path.localeCompare(b.path)),
      [
        { path: "lineItems.[].productId", name: "products" },
        { path: "orderAdditionalFields.locationId", name: "locations" },
        { path: "orderUpdateFields.locationId", name: "locations" },
      ],
    );
    for (const item of found) assert.ok(definition.loadOptions?.[item.name]);
  });

  it("loads the products with their titles", async () => {
    const loader = def("shopify.api").loadOptions?.products;
    if (!loader) throw new Error("no products loader");
    const calls = mockFetch([{ body: { products: [{ id: 5, title: "Cap" }, { id: 6 }] } }]);
    const result = await loader({ config: {}, credential: tokenCredential, signal });
    assert.deepEqual(result, [
      { label: "Cap", value: "5" },
      { label: "6", value: "6" },
    ]);
    const url = new URL(calls[0]?.url ?? "");
    assert.equal(url.pathname, `/admin/api/${API_VERSION}/products.json`);
    assert.equal(url.searchParams.get("fields"), "id,title");
  });

  it("loads the locations with their names", async () => {
    const calls = mockFetch([
      {
        body: {
          locations: [
            { id: 1, name: "Shop" },
            { id: 2, name: "Depot" },
          ],
        },
      },
    ]);
    const options = await loadLocations();
    assert.deepEqual(options, [
      { label: "Shop", value: "1" },
      { label: "Depot", value: "2" },
    ]);
    const url = new URL(calls[0]?.url ?? "");
    assert.equal(url.pathname, `/admin/api/${API_VERSION}/locations.json`);
    assert.equal(url.searchParams.get("fields"), "id,name");
    assert.equal(url.searchParams.get("limit"), "250");
  });

  it("follows the pages", async () => {
    const calls = mockFetch([
      {
        body: { locations: [{ id: 1, name: "A" }] },
        headers: { link: `<${BASE}/locations.json?page_info=n2>; rel="next"` },
      },
      { body: { locations: [{ id: 2, name: "B" }] } },
    ]);
    const options = await loadLocations();
    assert.equal(options.length, 2);
    assert.equal(new URL(calls[1]?.url ?? "").searchParams.get("page_info"), "n2");
  });

  it("needs a Shopify credential", async () => {
    await assert.rejects(loadLocations(null), /Shopify credential/);
  });
});
