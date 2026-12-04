// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callGupshup, formBody, GupshupError, gupshupAccess } from "./api";
import { gupshupConfig } from "./config";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };

const credential = {
  type: "gupshup.api",
  data: {
    apiKey: "secret-key",
    appName: "my-app",
    sourcePhone: "917834811114",
    appId: "app-123",
  },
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
    const body = answer.body;
    return new Response(body === undefined || answer.status === 204 ? null : JSON.stringify(body), {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const formOf = (call: Call | undefined) =>
  Object.fromEntries(new URLSearchParams(String(call?.init.body)));

const run = async (config: Record<string, unknown>, cred = credential) => {
  const definition = def("gupshup.whatsapp");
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

const access = gupshupAccess(credential);
const build = (config: Record<string, unknown>) =>
  buildRequest(gupshupConfig.parse(config), access);

afterEach(() => mock.restoreAll());

describe("gupshup config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      gupshupConfig.safeParse({ resource: "template", operation: "sendSession" }).success,
      false,
    );
    assert.equal(
      gupshupConfig.safeParse({ resource: "template", operation: "list" }).success,
      true,
    );
  });
});

describe("gupshup request", () => {
  it("builds a session text message", () => {
    const request = build({
      resource: "message",
      operation: "sendSession",
      sessionMessageType: "text",
      destination: "917834811116",
      text: "Hello",
    });
    assert.equal(request.method, "POST");
    assert.equal(request.url, "https://api.gupshup.io/wa/api/v1/msg");
    assert.deepEqual(request.args, {
      channel: "whatsapp",
      source: "917834811114",
      destination: "917834811116",
      "src.name": "my-app",
      message: JSON.stringify({ type: "text", text: "Hello" }),
    });
  });

  it("builds a session raw JSON message", () => {
    const request = build({
      resource: "message",
      operation: "sendSession",
      sessionMessageType: "json",
      destination: "917834811116",
      messageJson:
        '{"type":"image","originalUrl":"https://a.test/img.png","previewUrl":"https://a.test/img.png"}',
    });
    assert.equal(
      request.args?.message,
      JSON.stringify({
        type: "image",
        originalUrl: "https://a.test/img.png",
        previewUrl: "https://a.test/img.png",
      }),
    );
  });

  it("builds a template message", () => {
    const request = build({
      resource: "message",
      operation: "sendTemplate",
      destination: "917834811116",
      template: '{"id":"tpl-1","params":["Ada"]}',
    });
    assert.equal(request.method, "POST");
    assert.equal(request.url, "https://api.gupshup.io/wa/api/v1/template/msg");
    assert.deepEqual(request.args, {
      channel: "whatsapp",
      source: "917834811114",
      destination: "917834811116",
      "src.name": "my-app",
      template: JSON.stringify({ id: "tpl-1", params: ["Ada"] }),
    });
  });

  it("builds a template list request", () => {
    const request = build({ resource: "template", operation: "list" });
    assert.equal(request.method, "GET");
    assert.equal(request.url, "https://api.gupshup.io/wa/app/app-123/template");
  });

  it("uses config overrides and validates required fields", () => {
    const request = build({
      resource: "message",
      operation: "sendSession",
      source: "111",
      srcName: "other-app",
      destination: "222",
      text: "Hi",
    });
    assert.equal(request.args?.source, "111");
    assert.equal(request.args?.["src.name"], "other-app");

    assert.throws(
      () => build({ resource: "message", operation: "sendSession", text: "Hi" }),
      /destination/,
    );
    assert.throws(
      () => build({ resource: "message", operation: "sendSession", destination: "222" }),
      /text/,
    );
    assert.throws(
      () =>
        build({
          resource: "message",
          operation: "sendSession",
          destination: "222",
          sessionMessageType: "json",
          messageJson: "[1]",
        }),
      /JSON object/,
    );
  });

  it("needs appId for template listing", () => {
    const noApp = gupshupAccess({ type: "gupshup.api", data: { apiKey: "k" } });
    assert.throws(
      () => buildRequest(gupshupConfig.parse({ resource: "template", operation: "list" }), noApp),
      /appId/,
    );
  });
});

describe("gupshup api", () => {
  it("drops empty values in form bodies", () => {
    const form = formBody({ a: "1", b: "", c: undefined, d: null });
    assert.equal(form.toString(), "a=1");
  });

  it("sends apikey header and form-encoded body", async () => {
    const calls = mockFetch([{ body: { status: "submitted", messageId: "m1" } }]);
    const answer = await callGupshup(
      access,
      {
        method: "POST",
        url: "https://api.gupshup.io/wa/api/v1/msg",
        args: {
          channel: "whatsapp",
          source: "1",
          destination: "2",
          "src.name": "a",
          message: "{}",
        },
      },
      options,
    );
    assert.deepEqual(answer, { status: "submitted", messageId: "m1" });
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers.apikey, "secret-key");
    assert.match(headers["content-type"] ?? "", /x-www-form-urlencoded/);
    assert.equal(formOf(calls[0])["src.name"], "a");
  });

  it("puts GET args in the query string", async () => {
    const calls = mockFetch([{ body: { templates: [] } }]);
    await callGupshup(
      access,
      { method: "GET", url: "https://api.gupshup.io/wa/app/1/template", args: { foo: "bar" } },
      options,
    );
    assert.equal(calls[0]?.url, "https://api.gupshup.io/wa/app/1/template?foo=bar");
    assert.equal(calls[0]?.init.body, undefined);
  });

  it("surfaces errors without leaking the api key", async () => {
    mockFetch([{ status: 401, body: { message: "Invalid API key" } }]);
    await assert.rejects(
      callGupshup(access, { method: "GET", url: "https://api.gupshup.io/x" }, options),
      (error: unknown) => {
        assert.ok(error instanceof GupshupError);
        assert.match(error.message, /Invalid API key/);
        assert.doesNotMatch(error.message, /secret-key/);
        return true;
      },
    );
  });

  it("treats error status bodies as failures", async () => {
    mockFetch([{ body: { status: "error", message: "Bad request" } }]);
    await assert.rejects(
      callGupshup(access, { method: "POST", url: "https://api.gupshup.io/x", args: {} }, options),
      /Bad request/,
    );
  });
});

describe("gupshup credential", () => {
  it("accepts credential shape without appId", async () => {
    const calls = mockFetch([]);
    await credentialTypes[0]?.test?.({ type: "gupshup.api", data: { apiKey: "k" } } as never);
    assert.equal(calls.length, 0);
  });

  it("checks templates when appId is present", async () => {
    const calls = mockFetch([{ body: { templates: [] } }]);
    await credentialTypes[0]?.test?.(credential as never);
    assert.equal(calls[0]?.url, "https://api.gupshup.io/wa/app/app-123/template");
    assert.equal(((calls[0]?.init.headers ?? {}) as Record<string, string>).apikey, "secret-key");
  });
});

describe("gupshup node", () => {
  it("sends a session message", async () => {
    const calls = mockFetch([{ body: { status: "submitted", messageId: "m1" } }]);
    const result = await run({
      resource: "message",
      operation: "sendSession",
      destination: "917834811116",
      text: "Hello",
    });
    assert.deepEqual(result, { port: "out", data: { status: "submitted", messageId: "m1" } });
    assert.deepEqual(formOf(calls[0]), {
      channel: "whatsapp",
      source: "917834811114",
      destination: "917834811116",
      "src.name": "my-app",
      message: JSON.stringify({ type: "text", text: "Hello" }),
    });
  });

  it("lists templates", async () => {
    const calls = mockFetch([{ body: { status: "success", templates: [{ id: "t1" }] } }]);
    const result = await run({ resource: "template", operation: "list" });
    assert.deepEqual(result, {
      port: "out",
      data: { status: "success", templates: [{ id: "t1" }] },
    });
    assert.equal(calls[0]?.init.method, "GET");
  });

  it("needs a Gupshup credential", async () => {
    const definition = def("gupshup.whatsapp");
    await assert.rejects(
      Promise.resolve(
        definition.run({
          config: definition.config.parse({ resource: "message", operation: "sendSession" }),
          credential: null,
          signal,
        } as never),
      ),
      /Gupshup credential/,
    );
  });
});
