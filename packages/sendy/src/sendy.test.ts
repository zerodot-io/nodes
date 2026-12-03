// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callSendy, SENDY_CREDENTIAL, sendyAccess, sendyErrorOf } from "./api";
import { sendyConfig } from "./config";
import { sendyCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "https://sendy.example.com/", apiKey: "sendy-secret-key" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: SENDY_CREDENTIAL,
  data: { baseUrl: "https://sendy.example.com", apiKey: "sendy-secret-key" },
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
    const answer = answers[calls.length - 1] ?? { text: "true" };
    const body = answer.text ?? (answer.status === 204 ? "" : JSON.stringify(answer.body ?? {}));
    return new Response(answer.status === 204 ? null : body, {
      status: answer.status ?? 200,
    });
  });
  return calls;
}

const formOf = (call: Call | undefined): URLSearchParams =>
  new URLSearchParams(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("sendy.api");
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

describe("sendy config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      sendyConfig.safeParse({ resource: "subscriber", operation: "create" }).success,
      false,
    );
    assert.equal(
      sendyConfig.safeParse({ resource: "campaign", operation: "create", brandId: "b1" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["sendy.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["sendy.apiKey"],
    );
  });

  it("requires brand ID for draft campaigns and recipients for sends", () => {
    assert.equal(
      sendyConfig.safeParse({
        resource: "campaign",
        operation: "create",
        fromName: "A",
        fromEmail: "a@example.com",
        replyTo: "a@example.com",
        title: "T",
        subject: "S",
        htmlText: "<p>Hi</p>",
        sendCampaign: false,
      }).success,
      false,
    );
    assert.equal(
      sendyConfig.safeParse({
        resource: "campaign",
        operation: "create",
        fromName: "A",
        fromEmail: "a@example.com",
        replyTo: "a@example.com",
        title: "T",
        subject: "S",
        htmlText: "<p>Hi</p>",
        sendCampaign: true,
      }).success,
      false,
    );
  });
});

describe("sendy credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => sendyAccess(null), /needs a Sendy credential/);
    assert.throws(
      () =>
        sendyAccess({
          type: SENDY_CREDENTIAL,
          data: { baseUrl: "https://sendy.example.com", apiKey: " " },
        }),
      /no "apiKey"/,
    );
    assert.throws(
      () => sendyAccess({ type: SENDY_CREDENTIAL, data: { baseUrl: " ", apiKey: "k" } }),
      /no "baseUrl"/,
    );
  });

  it("normalizes the base URL", () => {
    const resolved = sendyAccess({
      type: SENDY_CREDENTIAL,
      data: { baseUrl: "https://sendy.example.com/install/", apiKey: "k" },
    });
    assert.equal(resolved.baseUrl, "https://sendy.example.com/install/");
  });

  it("tests the credential with the brands endpoint", async () => {
    const calls = mockFetch([{ text: '[{"id":"1","name":"Brand"}]' }]);
    await sendyCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).toString(), "https://sendy.example.com/api/brands/get-brands.php");
    assert.equal(
      headersOf(calls[0])["content-type"],
      "application/x-www-form-urlencoded;charset=UTF-8",
    );
    assert.equal(formOf(calls[0]).get("api_key"), "sendy-secret-key");
  });

  it("fails the test with the Sendy message", async () => {
    mockFetch([{ text: "Invalid API key" }]);
    await assert.rejects(
      Promise.resolve(sendyCredential.test?.(credential as never)),
      /Invalid API key.*Check the API key/,
    );
  });
});

describe("sendy requests", () => {
  it("builds a subscribe request", () => {
    const request = buildRequest(
      sendyConfig.parse({
        resource: "subscriber",
        operation: "subscribe",
        email: "person@example.com",
        listId: "abc123",
        name: "Ada",
        gdpr: true,
        silent: true,
      }),
    );
    assert.deepEqual(request, {
      path: "/subscribe",
      apiKey: true,
      body: {
        email: "person@example.com",
        list: "abc123",
        name: "Ada",
        country: undefined,
        ipaddress: undefined,
        referrer: undefined,
        gdpr: "true",
        silent: "true",
        boolean: "true",
      },
    });
  });

  it("builds an unsubscribe request", () => {
    const request = buildRequest(
      sendyConfig.parse({
        resource: "subscriber",
        operation: "unsubscribe",
        email: "person@example.com",
        listId: "abc123",
      }),
    );
    assert.deepEqual(request, {
      path: "/unsubscribe",
      apiKey: false,
      body: { email: "person@example.com", list: "abc123", boolean: "true" },
    });
  });

  it("builds status and active count requests", () => {
    assert.deepEqual(
      buildRequest(
        sendyConfig.parse({
          resource: "subscriber",
          operation: "status",
          email: "person@example.com",
          listId: "abc123",
        }),
      ),
      {
        path: "/api/subscribers/subscription-status.php",
        apiKey: true,
        body: { email: "person@example.com", list_id: "abc123" },
      },
    );
    assert.deepEqual(
      buildRequest(
        sendyConfig.parse({ resource: "subscriber", operation: "activeCount", listId: "abc123" }),
      ),
      {
        path: "/api/subscribers/active-subscriber-count.php",
        apiKey: true,
        body: { list_id: "abc123" },
      },
    );
  });

  it("builds a delete request", () => {
    const request = buildRequest(
      sendyConfig.parse({
        resource: "subscriber",
        operation: "delete",
        email: "person@example.com",
        listId: "abc123",
      }),
    );
    assert.deepEqual(request, {
      path: "/api/subscribers/delete.php",
      apiKey: true,
      body: { list_id: "abc123", email: "person@example.com" },
    });
  });

  it("builds a campaign create request", () => {
    const request = buildRequest(
      sendyConfig.parse({
        resource: "campaign",
        operation: "create",
        fromName: "Ada",
        fromEmail: "ada@example.com",
        replyTo: "reply@example.com",
        title: "Launch",
        subject: "Hello",
        htmlText: "<p>Hello</p>",
        plainText: "Hello",
        listIds: "list1,list2",
        brandId: "1",
        sendCampaign: true,
        trackOpens: 1,
        trackClicks: 2,
      }),
    );
    assert.deepEqual(request, {
      path: "/api/campaigns/create.php",
      apiKey: true,
      body: {
        from_name: "Ada",
        from_email: "ada@example.com",
        reply_to: "reply@example.com",
        title: "Launch",
        subject: "Hello",
        html_text: "<p>Hello</p>",
        plain_text: "Hello",
        list_ids: "list1,list2",
        segment_ids: undefined,
        exclude_list_ids: undefined,
        exclude_segments_ids: undefined,
        brand_id: "1",
        query_string: undefined,
        track_opens: "1",
        track_clicks: "2",
        send_campaign: "1",
        schedule_date_time: undefined,
        schedule_timezone: undefined,
      },
    });
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () =>
        buildRequest(
          sendyConfig.parse({ resource: "subscriber", operation: "subscribe", listId: "l" }),
        ),
      /needs "email"|email/i,
    );
    assert.throws(
      () =>
        buildRequest(
          sendyConfig.parse({
            resource: "campaign",
            operation: "create",
            fromName: "A",
            fromEmail: "a@example.com",
            replyTo: "a@example.com",
            title: "T",
            subject: "S",
            htmlText: "<p>Hi</p>",
            sendCampaign: false,
          }),
        ),
      /needs a brand ID|brandId/i,
    );
  });
});

describe("sendy network calls", () => {
  it("sends form-encoded subscribe requests", async () => {
    const calls = mockFetch([{ text: "true" }]);
    const result = await run({
      resource: "subscriber",
      operation: "subscribe",
      email: "person@example.com",
      listId: "abc123",
      name: "Ada",
    });

    assert.equal(calls[0]?.url, "https://sendy.example.com/subscribe");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(
      headersOf(calls[0])["content-type"],
      "application/x-www-form-urlencoded;charset=UTF-8",
    );
    const form = formOf(calls[0]);
    assert.equal(form.get("api_key"), "sendy-secret-key");
    assert.equal(form.get("email"), "person@example.com");
    assert.equal(form.get("list"), "abc123");
    assert.equal(form.get("name"), "Ada");
    assert.equal(form.get("boolean"), "true");
    assert.deepEqual(result, { port: "out", data: { result: "true" } });
  });

  it("runs subscriber operations", async () => {
    const calls = mockFetch([
      { text: "1" },
      { text: "Subscribed" },
      { text: "42" },
      { text: "true" },
    ]);

    assert.deepEqual(
      await run({
        resource: "subscriber",
        operation: "unsubscribe",
        email: "a@b.com",
        listId: "l1",
      }),
      { port: "out", data: { result: "1" } },
    );
    assert.deepEqual(
      await run({ resource: "subscriber", operation: "status", email: "a@b.com", listId: "l1" }),
      { port: "out", data: { result: "Subscribed" } },
    );
    assert.deepEqual(
      await run({ resource: "subscriber", operation: "activeCount", listId: "l1" }),
      { port: "out", data: { result: "42" } },
    );
    assert.deepEqual(
      await run({ resource: "subscriber", operation: "delete", email: "a@b.com", listId: "l1" }),
      { port: "out", data: { result: "true" } },
    );

    assert.equal(urlOf(calls[0]).pathname, "/unsubscribe");
    assert.equal(formOf(calls[0]).get("api_key"), null);
    assert.equal(urlOf(calls[1]).pathname, "/api/subscribers/subscription-status.php");
    assert.equal(urlOf(calls[2]).pathname, "/api/subscribers/active-subscriber-count.php");
    assert.equal(urlOf(calls[3]).pathname, "/api/subscribers/delete.php");
  });

  it("creates a campaign", async () => {
    const calls = mockFetch([{ text: "Campaign created" }]);
    const result = await run({
      resource: "campaign",
      operation: "create",
      fromName: "Ada",
      fromEmail: "ada@example.com",
      replyTo: "reply@example.com",
      title: "Launch",
      subject: "Hello",
      htmlText: "<p>Hello</p>",
      brandId: "1",
      sendCampaign: false,
    });

    assert.equal(urlOf(calls[0]).pathname, "/api/campaigns/create.php");
    assert.equal(formOf(calls[0]).get("brand_id"), "1");
    assert.equal(formOf(calls[0]).get("send_campaign"), "0");
    assert.deepEqual(result, { port: "out", data: { result: "Campaign created" } });
  });

  it("maps Sendy error responses", async () => {
    mockFetch([{ text: "Invalid list ID." }]);
    await assert.rejects(
      run({ resource: "subscriber", operation: "activeCount", listId: "bad" }),
      /Invalid list ID\..*Check the list ID/,
    );

    mockFetch([{ text: "Already subscribed." }]);
    await assert.rejects(
      run({ resource: "subscriber", operation: "subscribe", email: "a@b.com", listId: "l1" }),
      /Already subscribed/,
    );
  });

  it("never leaks the API key in errors", async () => {
    mockFetch([{ text: "Invalid API key" }]);
    await assert.rejects(
      callSendy(access, { path: "/api/brands/get-brands.php", body: {}, apiKey: true }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /sendy-secret-key/);
        assert.match(message, /Invalid API key/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "subscriber", operation: "activeCount", listId: "l1" }, null),
      /needs a Sendy credential/,
    );
  });
});

describe("sendy error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = sendyErrorOf("/subscribe", 200, null, "Invalid API key");
    assert.match(error.message, /Invalid API key/);
    assert.doesNotMatch(error.message, /sendy-secret-key/);
    assert.equal(error.status, 200);
  });
});
