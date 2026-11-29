// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { basicAuth, callMailgun, MailgunError, mailgunAccess } from "./api";
import { mailgunConfig } from "./config";
import { mailgunCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildForm, buildSend, deliveryTimeOf } from "./request";
import {
  checkMailgunEvent,
  eventOf,
  mailgunSignature,
  signatureOf,
  triggerConfig,
  verifyMailgunRequest,
} from "./trigger";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const KEY = "key-secret";
const SIGNING = "signing-secret";
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: "mailgun.apiKey",
  data: {
    apiDomain: "api.eu.mailgun.net",
    emailDomain: "mg.example.com",
    apiKey: KEY,
    webhookSigningKey: SIGNING,
  },
};
const access = mailgunAccess(credential);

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
    return new Response(JSON.stringify(answer.body ?? {}), {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const config = (extra: Record<string, unknown> = {}) =>
  mailgunConfig.parse({
    fromEmail: "Me <me@mg.example.com>",
    toEmail: "a@example.com, b@example.com",
    subject: "Hi",
    text: "Hello",
    ...extra,
  });

const binary = (name: string, content: string, fileName: string) => ({
  binary: {
    [name]: {
      data: Buffer.from(content).toString("base64"),
      mimeType: "text/plain",
      fileName,
    },
  },
});

afterEach(() => mock.restoreAll());

describe("mailgun access", () => {
  it("reads the credential and defaults to the US region", () => {
    assert.equal(access.apiDomain, "api.eu.mailgun.net");
    const us = mailgunAccess({
      type: "mailgun.apiKey",
      data: { emailDomain: "mg.example.com", apiKey: KEY },
    });
    assert.equal(us.apiDomain, "api.mailgun.net");
    assert.equal(us.webhookSigningKey, undefined);
  });

  it("fails for a wrong credential", () => {
    assert.throws(() => mailgunAccess(null), /needs a Mailgun credential/);
    assert.throws(
      () => mailgunAccess({ type: "mailgun.apiKey", data: { apiKey: KEY } }),
      /emailDomain/,
    );
    assert.throws(
      () => mailgunAccess({ type: "mailgun.apiKey", data: { emailDomain: "x.com" } }),
      /apiKey/,
    );
    assert.throws(
      () =>
        mailgunAccess({
          type: "mailgun.apiKey",
          data: { emailDomain: "x.com", apiKey: KEY, apiDomain: "evil.example" },
        }),
      /apiDomain/,
    );
  });

  it("uses api as the Basic user", () => {
    assert.equal(basicAuth("k"), `Basic ${Buffer.from("api:k").toString("base64")}`);
  });
});

describe("mailgun request", () => {
  it("builds the form of a message", () => {
    const form = buildForm(config({ ccEmail: "c@example.com", bccEmail: "d@example.com" }), null);
    assert.equal(form.get("from"), "Me <me@mg.example.com>");
    assert.equal(form.get("to"), "a@example.com,b@example.com");
    assert.equal(form.get("cc"), "c@example.com");
    assert.equal(form.get("bcc"), "d@example.com");
    assert.equal(form.get("subject"), "Hi");
    assert.equal(form.get("text"), "Hello");
    assert.equal(form.has("html"), false);
    assert.equal(form.has("o:tag"), false);
  });

  it("needs a body or a template", () => {
    assert.throws(() => buildForm(config({ text: "" }), null), /"text", "html", or a template/);
    assert.doesNotThrow(() => buildForm(config({ text: "", options: { template: "t1" } }), null));
    assert.doesNotThrow(() => buildForm(config({ text: "", html: "<p>Hi</p>" }), null));
  });

  it("needs a sender and a recipient", () => {
    assert.throws(() => buildForm(config({ fromEmail: " " }), null), /fromEmail/);
    assert.throws(() => buildForm(config({ toEmail: " , " }), null), /toEmail/);
  });

  it("adds the options", () => {
    const form = buildForm(
      config({
        options: {
          replyTo: "r@example.com",
          tags: "a, b",
          deliveryTime: "2030-01-31T10:00:00Z",
          tracking: "yes",
          trackingClicks: "htmlonly",
          trackingOpens: "no",
          testMode: true,
          requireTls: true,
          customHeaders: '{"X-My": "one"}',
          customVariables: '{"order": 12, "name": "Ann"}',
        },
      }),
      null,
    );
    assert.equal(form.get("h:Reply-To"), "r@example.com");
    assert.deepEqual(form.getAll("o:tag"), ["a", "b"]);
    assert.equal(form.get("o:deliverytime"), "Thu, 31 Jan 2030 10:00:00 +0000");
    assert.equal(form.get("o:tracking"), "yes");
    assert.equal(form.get("o:tracking-clicks"), "htmlonly");
    assert.equal(form.get("o:tracking-opens"), "no");
    assert.equal(form.get("o:testmode"), "yes");
    assert.equal(form.get("o:require-tls"), "true");
    assert.equal(form.get("h:X-My"), "one");
    assert.equal(form.get("v:order"), "12");
    assert.equal(form.get("v:name"), "Ann");
  });

  it("leaves out tracking for the domain setting", () => {
    const form = buildForm(
      config({ options: { tracking: "default", trackingClicks: "default" } }),
      null,
    );
    assert.equal(form.has("o:tracking"), false);
    assert.equal(form.has("o:tracking-clicks"), false);
  });

  it("refuses more than 3 tags and a bad date", () => {
    assert.throws(() => buildForm(config({ options: { tags: "a,b,c,d" } }), null), /at most 3/);
    assert.throws(() => deliveryTimeOf("soon"), /not a date/);
  });

  it("refuses JSON that is not an object", () => {
    assert.throws(
      () => buildForm(config({ options: { customHeaders: "{oops" } }), null),
      /customHeaders" must be JSON/,
    );
    assert.throws(
      () => buildForm(config({ options: { customVariables: "[1]" } }), null),
      /must be a JSON object/,
    );
  });

  it("adds a template with variables", () => {
    const form = buildForm(
      config({
        text: "",
        options: {
          template: "welcome",
          templateVersion: "v2",
          templateVariables: '{"name": "Ann", "n": 3}',
        },
      }),
      null,
    );
    assert.equal(form.get("template"), "welcome");
    assert.equal(form.get("t:version"), "v2");
    assert.deepEqual(JSON.parse(String(form.get("t:variables"))), { name: "Ann", n: 3 });
  });

  it("adds attachments from the binary data", async () => {
    const input = {
      binary: { ...binary("a", "one", "a.txt").binary, ...binary("b", "two", "b.txt").binary },
    };
    const form = buildForm(config({ attachments: "a, b" }), input);
    const files = form.getAll("attachment");
    assert.equal(files.length, 2);
    const [first, second] = files;
    assert.ok(first instanceof File && second instanceof File);
    assert.equal(first.name, "a.txt");
    assert.equal(await first.text(), "one");
    assert.equal(first.type, "text/plain");
    assert.equal(second.name, "b.txt");
  });

  it("fails for an attachment that is not there", () => {
    assert.throws(() => buildForm(config({ attachments: "missing" }), {}));
  });

  it("makes the path with the domain", () => {
    const call = buildSend(config(), "mg.example.com", null);
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/v3/mg.example.com/messages");
  });
});

describe("callMailgun", () => {
  it("sends a multipart form with Basic auth to the region", async () => {
    const calls = mockFetch([{ body: { id: "<1@mg>", message: "Queued. Thank you." } }]);
    const data = await callMailgun(access, buildSend(config(), access.emailDomain, null), options);
    assert.deepEqual(data, { id: "<1@mg>", message: "Queued. Thank you." });
    const [call] = calls;
    assert.equal(call?.url, "https://api.eu.mailgun.net/v3/mg.example.com/messages");
    assert.equal(call?.init.method, "POST");
    const headers = call?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, basicAuth(KEY));
    assert.equal(headers["content-type"], undefined);
    assert.ok(call?.init.body instanceof FormData);
    assert.equal(call.init.body.get("subject"), "Hi");
  });

  it("gives the Mailgun message and a hint for an error", async () => {
    mockFetch([{ status: 401, body: { message: "Forbidden" } }]);
    await assert.rejects(
      callMailgun(access, { method: "GET", path: "/v4/domains/x" }, options),
      (error: unknown) => {
        assert.ok(error instanceof MailgunError);
        assert.equal(error.status, 401);
        assert.match(error.message, /Forbidden/);
        assert.match(error.message, /API Domain/);
        assert.doesNotMatch(error.message, new RegExp(KEY));
        return true;
      },
    );
  });

  it("handles an error without a JSON body", async () => {
    mock.method(globalThis, "fetch", async () => new Response("bad", { status: 500 }));
    await assert.rejects(
      callMailgun(access, { method: "GET", path: "/v4/domains/x" }, options),
      /failed \(500\)/,
    );
  });

  it("reads Retry-After for a rate limit", async () => {
    mockFetch([{ status: 429, body: {}, headers: { "retry-after": "7" } }]);
    await assert.rejects(
      callMailgun(access, { method: "GET", path: "/v4/domains/x" }, options),
      (error: unknown) => {
        assert.ok(error instanceof MailgunError);
        assert.equal(error.status, 429);
        assert.equal(error.retryAfter, 7);
        assert.match(error.message, /Try again in 7 seconds/);
        return true;
      },
    );
  });
});

describe("mailgun node", () => {
  it("sends an email", async () => {
    const calls = mockFetch([{ body: { id: "<1@mg>", message: "Queued. Thank you." } }]);
    const definition = def("mailgun.api");
    const result = await definition.run({
      config: definition.config.parse({
        fromEmail: "me@mg.example.com",
        toEmail: "a@example.com",
        subject: "Hi",
        html: "<p>Hi</p>",
        attachments: "data",
      }),
      input: binary("data", "file", "f.txt"),
      credential,
      signal,
      scope: {},
      tables: null,
      sandbox: null,
    } as never);
    assert.deepEqual(result, {
      port: "out",
      data: { id: "<1@mg>", message: "Queued. Thank you." },
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.url, "https://api.eu.mailgun.net/v3/mg.example.com/messages");
  });

  it("is in the list with its credential type", () => {
    assert.deepEqual(nodes.map((node) => node.type).sort(), ["mailgun.api", "trigger.mailgun"]);
    assert.deepEqual(def("mailgun.api").credentialTypes, ["mailgun.apiKey"]);
    assert.deepEqual(def("trigger.mailgun").credentialTypes, ["mailgun.apiKey"]);
    assert.equal(credentialTypes[0]?.type, "mailgun.apiKey");
  });
});

describe("mailgun credential", () => {
  it("marks the secrets", () => {
    assert.deepEqual(mailgunCredential.secretFields, ["apiKey", "webhookSigningKey"]);
  });

  it("accepts the US and the EU domain only", () => {
    const fields = mailgunCredential.fields;
    const base = { emailDomain: "mg.example.com", apiKey: KEY };
    assert.equal(fields.safeParse({ ...base, apiDomain: "api.mailgun.net" }).success, true);
    assert.equal(fields.safeParse({ ...base, apiDomain: "api.eu.mailgun.net" }).success, true);
    assert.equal(fields.safeParse({ ...base, apiDomain: "evil.example" }).success, false);
    assert.equal(fields.safeParse(base).success, true);
  });

  it("tests with a GET of the domain", async () => {
    const calls = mockFetch([{ body: { domain: { name: "mg.example.com" } } }]);
    await mailgunCredential.test?.(credential as never);
    assert.equal(calls[0]?.url, "https://api.eu.mailgun.net/v4/domains/mg.example.com");
    assert.equal(calls[0]?.init.method, "GET");
  });

  it("fails the test for a bad key", async () => {
    mockFetch([{ status: 401, body: { message: "Invalid private key" } }]);
    await assert.rejects(mailgunCredential.test?.(credential as never) ?? Promise.resolve(), /401/);
  });
});

const NOW = 1_700_000_000_000;
const signed = (event: Record<string, unknown>, timestamp = String(NOW / 1000), key = SIGNING) => {
  const token = "tok123";
  return {
    signature: { timestamp, token, signature: mailgunSignature(key, timestamp, token) },
    "event-data": event,
  };
};

describe("mailgun signature", () => {
  it("is the HMAC-SHA256 hex of timestamp and token", () => {
    const sig = mailgunSignature("k", "1", "t");
    assert.match(sig, /^[0-9a-f]{64}$/);
    assert.equal(sig, mailgunSignature("k", "1", "t"));
    assert.notEqual(sig, mailgunSignature("k2", "1", "t"));
  });

  it("accepts a valid signature", () => {
    assert.equal(verifyMailgunRequest(SIGNING, signed({ event: "delivered" })), true);
  });

  it("refuses a wrong key, a changed token, and a bad body", () => {
    assert.equal(verifyMailgunRequest("other", signed({ event: "delivered" })), false);
    const body = signed({ event: "delivered" });
    body.signature.token = "other";
    assert.equal(verifyMailgunRequest(SIGNING, body), false);
    assert.equal(verifyMailgunRequest(SIGNING, {}), false);
    assert.equal(verifyMailgunRequest(SIGNING, null), false);
    assert.equal(verifyMailgunRequest(SIGNING, { signature: { timestamp: 1 } }), false);
  });

  it("refuses a signature with another length", () => {
    const body = signed({ event: "delivered" });
    body.signature.signature = "abc";
    assert.equal(verifyMailgunRequest(SIGNING, body), false);
  });

  it("checks the replay window", () => {
    const body = signed({ event: "delivered" });
    assert.equal(verifyMailgunRequest(SIGNING, body, 60, NOW + 30_000), true);
    assert.equal(verifyMailgunRequest(SIGNING, body, 60, NOW + 120_000), false);
    assert.equal(verifyMailgunRequest(SIGNING, body, 60, NOW - 120_000), false);
    assert.equal(verifyMailgunRequest(SIGNING, body, undefined, NOW + 999_999_000), true);
    const bad = signed({ event: "delivered" }, "not-a-number");
    assert.equal(verifyMailgunRequest(SIGNING, bad, 60, NOW), false);
  });

  it("reads a numeric timestamp", () => {
    assert.deepEqual(signatureOf({ signature: { timestamp: 5, token: "t", signature: "s" } }), {
      timestamp: "5",
      token: "t",
      signature: "s",
    });
  });
});

describe("mailgun events", () => {
  const parse = (value: unknown) => triggerConfig.parse(value);

  it("maps the event names", () => {
    assert.equal(eventOf({ event: "delivered" }), "delivered");
    assert.equal(eventOf({ event: "failed", severity: "permanent" }), "permanent_fail");
    assert.equal(eventOf({ event: "failed", severity: "temporary" }), "temporary_fail");
    assert.equal(eventOf({ event: "failed" }), "permanent_fail");
    assert.equal(eventOf({ event: "stored" }), undefined);
    assert.equal(eventOf({}), undefined);
  });

  it("accepts a chosen event and gives the input", () => {
    const body = signed({
      event: "clicked",
      timestamp: 1_700_000_000.5,
      recipient: "a@example.com",
      url: "https://example.com",
      tags: ["x"],
      message: { headers: { "message-id": "m1", subject: "Hi" } },
      "user-variables": { order: "12" },
    });
    const verdict = checkMailgunEvent(parse({ events: ["clicked"] }), body);
    assert.equal(verdict.verdict, "accept");
    if (verdict.verdict !== "accept") return;
    assert.deepEqual(
      { ...(verdict.input as Record<string, unknown>), eventData: undefined },
      {
        type: "clicked",
        event: "clicked",
        severity: null,
        recipient: "a@example.com",
        timestamp: 1_700_000_000.5,
        messageId: "m1",
        subject: "Hi",
        tags: ["x"],
        reason: null,
        url: "https://example.com",
        deliveryStatus: {},
        userVariables: { order: "12" },
        eventData: undefined,
      },
    );
  });

  it("ignores other events, and accepts all with *", () => {
    const body = signed({ event: "opened" });
    assert.equal(checkMailgunEvent(parse({ events: ["delivered"] }), body).verdict, "ignore");
    assert.equal(checkMailgunEvent(parse({ events: ["*"] }), body).verdict, "accept");
  });

  it("separates the two failures", () => {
    const body = signed({ event: "failed", severity: "temporary" });
    assert.equal(checkMailgunEvent(parse({ events: ["permanent_fail"] }), body).verdict, "ignore");
    assert.equal(checkMailgunEvent(parse({ events: ["temporary_fail"] }), body).verdict, "accept");
  });

  it("ignores a body without event data", () => {
    assert.equal(checkMailgunEvent(parse({}), { signature: {} }).verdict, "ignore");
    assert.equal(checkMailgunEvent(parse({}), null).verdict, "ignore");
  });
});

describe("mailgun webhook", () => {
  const webhook = (() => {
    const trigger = def("trigger.mailgun");
    if (!trigger.webhook) throw new Error("no webhook");
    return trigger.webhook;
  })();

  const receive = (
    body: unknown,
    cred: Cred | null = credential,
    extra: Record<string, unknown> = { events: ["delivered"] },
    rawBody?: string,
  ) =>
    webhook.receive({
      config: extra,
      credential: cred,
      request: { method: "POST", headers: {}, query: {}, body, rawBody },
      url: "https://zerodot.example/hooks/abc",
      workflow: { id: "w", name: "w" },
      node: { id: "n", name: "n" },
      state: null,
      signal,
    } as never);

  it("accepts a signed event", async () => {
    const verdict = await receive(signed({ event: "delivered", recipient: "a@example.com" }));
    assert.equal(verdict.verdict, "accept");
  });

  it("refuses a bad signature", async () => {
    const verdict = await receive(signed({ event: "delivered" }, undefined, "other-key"));
    assert.deepEqual(verdict, { verdict: "forbidden", status: 401 });
  });

  it("refuses when the credential has no signing key", async () => {
    const verdict = await receive(signed({ event: "delivered" }), {
      type: "mailgun.apiKey",
      data: { emailDomain: "mg.example.com", apiKey: KEY },
    });
    assert.deepEqual(verdict, { verdict: "forbidden", status: 401 });
  });

  it("refuses without a credential", async () => {
    const verdict = await receive(signed({ event: "delivered" }), null);
    assert.deepEqual(verdict, { verdict: "forbidden", status: 401 });
  });

  it("refuses an old request when the window is set", async () => {
    const old = signed({ event: "delivered" }, "1000");
    const verdict = await receive(old, credential, {
      events: ["delivered"],
      additionalFields: { maxAgeSeconds: 60 },
    });
    assert.deepEqual(verdict, { verdict: "forbidden", status: 401 });
  });

  it("reads the raw body when the body is not parsed", async () => {
    const body = signed({ event: "delivered" });
    const verdict = await receive(
      undefined,
      credential,
      { events: ["delivered"] },
      JSON.stringify(body),
    );
    assert.equal(verdict.verdict, "accept");
    const bad = await receive(undefined, credential, { events: ["delivered"] }, "{oops");
    assert.equal(bad.verdict, "forbidden");
  });

  it("checks the signing key on activate", async () => {
    const context = { credential, signal } as never;
    assert.deepEqual(await webhook.activate?.(context), {});
    await assert.rejects(
      webhook.activate?.({
        credential: { type: "mailgun.apiKey", data: { emailDomain: "a.com", apiKey: KEY } },
        signal,
      } as never) ?? Promise.resolve(),
      /webhookSigningKey/,
    );
  });
});
