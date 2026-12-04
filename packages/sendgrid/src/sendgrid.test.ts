// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callSendGrid, SENDGRID_CREDENTIAL, sendgridAccess, sendgridErrorOf } from "./api";
import { sendgridConfig } from "./config";
import { sendgridCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { apiKey: "sg-secret-key", baseUrl: "https://api.sendgrid.com" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: SENDGRID_CREDENTIAL,
  data: { apiKey: "sg-secret-key", baseUrl: "https://api.sendgrid.com" },
};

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
    return new Response(
      answer.status === 204 || (answer.status === 202 && body === "") ? null : body,
      {
        status: answer.status ?? 200,
        headers: answer.status === 429 ? { "retry-after": "0" } : undefined,
      },
    );
  });
  return calls;
}

const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("sendgrid.api");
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

describe("sendgrid config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      sendgridConfig.safeParse({ resource: "mail", operation: "getAll" }).success,
      false,
    );
    assert.equal(
      sendgridConfig.safeParse({
        resource: "mail",
        operation: "send",
        fromEmail: "from@example.com",
        to: "to@example.com",
        subject: "Hi",
        text: "Hello",
      }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["sendgrid.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["sendgrid.apiKey"],
    );
  });

  it("requires template generation on create", () => {
    assert.equal(
      sendgridConfig.safeParse({
        resource: "template",
        operation: "create",
        name: "Welcome",
      }).success,
      false,
    );
  });
});

describe("sendgrid credential", () => {
  it("needs the right type and an API key", () => {
    assert.throws(() => sendgridAccess(null), /needs a SendGrid API key credential/);
    assert.throws(
      () => sendgridAccess({ type: SENDGRID_CREDENTIAL, data: { apiKey: " " } }),
      /no "apiKey"/,
    );
  });

  it("normalizes base URL", () => {
    assert.deepEqual(
      sendgridAccess({
        type: SENDGRID_CREDENTIAL,
        data: { apiKey: "key", baseUrl: "https://api.eu.sendgrid.com/" },
      }),
      { apiKey: "key", baseUrl: "https://api.eu.sendgrid.com" },
    );
  });

  it("tests the key with the scopes endpoint", async () => {
    const calls = mockFetch([{ body: { scopes: ["mail.send"] } }]);
    await sendgridCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v3/scopes");
    assert.equal(headersOf(calls[0]).authorization, "Bearer sg-secret-key");
  });
});

describe("sendgrid requests", () => {
  it("builds a simple mail send", () => {
    const request = buildRequest(
      sendgridConfig.parse({
        resource: "mail",
        operation: "send",
        fromEmail: "from@example.com",
        fromName: "Sender",
        to: "a@example.com, b@example.com",
        subject: "Hello",
        text: "Plain",
        html: "<p>Hi</p>",
        replyToEmail: "reply@example.com",
        categories: ["welcome"],
        sandboxMode: true,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/v3/mail/send",
      body: {
        personalizations: [
          { to: [{ email: "a@example.com" }, { email: "b@example.com" }], subject: "Hello" },
        ],
        from: { email: "from@example.com", name: "Sender" },
        subject: "Hello",
        content: [
          { type: "text/plain", value: "Plain" },
          { type: "text/html", value: "<p>Hi</p>" },
        ],
        reply_to: { email: "reply@example.com" },
        categories: ["welcome"],
        mail_settings: { sandbox_mode: { enable: true } },
      },
    });
  });

  it("builds contact and list requests", () => {
    assert.deepEqual(
      buildRequest(
        sendgridConfig.parse({
          resource: "contact",
          operation: "upsert",
          contacts: [{ email: "a@example.com", first_name: "A" }],
          listIds: ["list-1"],
        }),
      ),
      {
        method: "PUT",
        path: "/v3/marketing/contacts",
        body: { contacts: [{ email: "a@example.com", first_name: "A" }], list_ids: ["list-1"] },
      },
    );

    assert.deepEqual(
      buildRequest(
        sendgridConfig.parse({
          resource: "contact",
          operation: "search",
          query: 'email="a@example.com"',
        }),
      ),
      {
        method: "POST",
        path: "/v3/marketing/contacts/search",
        body: { query: 'email="a@example.com"' },
      },
    );

    assert.deepEqual(
      buildRequest(
        sendgridConfig.parse({
          resource: "contact",
          operation: "getByEmails",
          emails: "a@example.com\nb@example.com",
        }),
      ),
      {
        method: "POST",
        path: "/v3/marketing/contacts/search/emails",
        body: { emails: ["a@example.com", "b@example.com"] },
      },
    );

    assert.deepEqual(
      buildRequest(
        sendgridConfig.parse({ resource: "contact", operation: "delete", ids: "id1,id2" }),
      ),
      { method: "DELETE", path: "/v3/marketing/contacts", query: { ids: "id1,id2" } },
    );

    assert.deepEqual(
      buildRequest(
        sendgridConfig.parse({ resource: "list", operation: "create", name: "Newsletter" }),
      ),
      { method: "POST", path: "/v3/marketing/lists", body: { name: "Newsletter" } },
    );
  });

  it("builds template and stats requests", () => {
    assert.deepEqual(
      buildRequest(
        sendgridConfig.parse({
          resource: "template",
          operation: "getAll",
          generations: "dynamic",
          pageSize: 10,
          pageToken: "next",
        }),
      ),
      {
        method: "GET",
        path: "/v3/templates",
        query: { page_size: 10, generations: "dynamic", page_token: "next" },
      },
    );

    assert.deepEqual(
      buildRequest(
        sendgridConfig.parse({
          resource: "stat",
          operation: "getGlobal",
          startDate: "2026-01-01",
          endDate: "2026-01-31",
          aggregatedBy: "day",
        }),
      ),
      {
        method: "GET",
        path: "/v3/stats",
        query: { start_date: "2026-01-01", end_date: "2026-01-31", aggregated_by: "day" },
      },
    );
  });
});

describe("sendgrid network calls", () => {
  it("sends bearer auth and handles 202 empty mail send", async () => {
    const calls = mockFetch([{ status: 202, text: "" }]);
    const result = await run({
      resource: "mail",
      operation: "send",
      fromEmail: "from@example.com",
      to: "to@example.com",
      subject: "Hello",
      text: "Body",
    });

    assert.equal(calls[0]?.url, "https://api.sendgrid.com/v3/mail/send");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer sg-secret-key");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(result, { port: "out", data: { success: true, statusCode: 202 } });
  });

  it("returns 202 job_id for contact upsert", async () => {
    mockFetch([{ status: 202, body: { job_id: "job-123" } }]);
    const result = await run({
      resource: "contact",
      operation: "upsert",
      contacts: [{ email: "a@example.com" }],
    });
    assert.deepEqual(result, { port: "out", data: { job_id: "job-123" } });
  });

  it("parses SendGrid error arrays", async () => {
    mockFetch([
      {
        status: 400,
        body: { errors: [{ field: "from.email", message: "invalid", error_id: "e1" }] },
      },
    ]);
    await assert.rejects(
      run({
        resource: "mail",
        operation: "send",
        fromEmail: "bad",
        to: "to@example.com",
        subject: "Hi",
        text: "Body",
      }),
      /from\.email: invalid.*SendGrid rejected the request/,
    );
  });

  it("retries on 429", async () => {
    const calls = mockFetch([
      { status: 429, body: { errors: [{ message: "rate limit" }] } },
      { body: { scopes: ["mail.send"] } },
    ]);
    const data = await callSendGrid(access, { method: "GET", path: "/v3/scopes" }, options);
    assert.equal(calls.length, 2);
    assert.deepEqual(data, { scopes: ["mail.send"] });
  });

  it("waits before retrying when a 429 has no Retry-After header", async () => {
    const calls: Call[] = [];
    mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      if (calls.length === 1) {
        return new Response(JSON.stringify({ errors: [{ message: "rate limit" }] }), {
          status: 429,
        });
      }
      return new Response(JSON.stringify({ scopes: ["mail.send"] }), { status: 200 });
    });
    const started = Date.now();
    const data = await callSendGrid(access, { method: "GET", path: "/v3/scopes" }, options);
    assert.equal(calls.length, 2);
    assert.deepEqual(data, { scopes: ["mail.send"] });
    assert.ok(Date.now() - started >= 450, "the first backoff is 500 ms");
  });

  it("never leaks the API key in errors", async () => {
    mockFetch([{ status: 401, body: { errors: [{ message: "invalid key" }] } }]);
    await assert.rejects(
      callSendGrid(access, { method: "GET", path: "/v3/scopes" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /sg-secret-key/);
        assert.match(message, /did not accept the API key/);
        return true;
      },
    );
  });
});

describe("sendgrid error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = sendgridErrorOf("GET /v3/scopes", 403, {
      errors: [{ message: "forbidden" }],
    });
    assert.match(error.message, /forbidden/);
    assert.match(error.message, /may lack the required permission/);
    assert.equal(error.status, 403);
  });
});
