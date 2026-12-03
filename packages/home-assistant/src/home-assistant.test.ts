// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  callHomeAssistant,
  HOME_ASSISTANT_CREDENTIAL,
  homeAssistantAccess,
  homeAssistantErrorOf,
} from "./api";
import { homeAssistantConfig } from "./config";
import { homeAssistantCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "http://ha.local:8123", accessToken: "ha-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: HOME_ASSISTANT_CREDENTIAL,
  data: { baseUrl: "http://ha.local:8123", accessToken: "ha-secret-token" },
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
    const body =
      answer.text !== undefined
        ? answer.text
        : answer.status === 204
          ? ""
          : JSON.stringify(answer.body ?? {});
    return new Response(answer.status === 204 ? null : body, {
      status: answer.status ?? 200,
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown =>
  call?.init.body ? JSON.parse(String(call.init.body)) : undefined;
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("home_assistant.api");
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

describe("home assistant config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      homeAssistantConfig.safeParse({ resource: "state", operation: "call" }).success,
      false,
    );
    assert.equal(
      homeAssistantConfig.safeParse({ resource: "service", operation: "call" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["home_assistant.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["home_assistant.api"],
    );
  });
});

describe("home assistant credential", () => {
  it("needs the right type and fields", () => {
    assert.throws(() => homeAssistantAccess(null), /needs a Home Assistant credential/);
    assert.throws(
      () =>
        homeAssistantAccess({
          type: HOME_ASSISTANT_CREDENTIAL,
          data: { baseUrl: "", accessToken: "token" },
        }),
      /no "baseUrl"/,
    );
    assert.throws(
      () =>
        homeAssistantAccess({
          type: HOME_ASSISTANT_CREDENTIAL,
          data: { baseUrl: "http://ha.local", accessToken: " " },
        }),
      /no "accessToken"/,
    );
  });

  it("tests the token with the api endpoint", async () => {
    const calls = mockFetch([{ body: { message: "API running." } }]);
    await homeAssistantCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/");
    assert.equal(headersOf(calls[0]).authorization, "Bearer ha-secret-token");
  });

  it("fails the test with the Home Assistant message", async () => {
    mockFetch([{ status: 401, body: { message: "Invalid access token" } }]);
    await assert.rejects(
      Promise.resolve(homeAssistantCredential.test?.(credential as never)),
      /Invalid access token|did not accept the access token/,
    );
  });
});

describe("home assistant requests", () => {
  it("gets one state", () => {
    const request = buildRequest(
      homeAssistantConfig.parse({ resource: "state", operation: "get", entityId: "light.kitchen" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/states/light.kitchen" });
  });

  it("gets many states", () => {
    const request = buildRequest(
      homeAssistantConfig.parse({ resource: "state", operation: "getMany" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/states" });
  });

  it("calls a service", () => {
    const request = buildRequest(
      homeAssistantConfig.parse({
        resource: "service",
        operation: "call",
        domain: "light",
        service: "turn_on",
        serviceData: '{"entity_id":"light.kitchen","brightness":200}',
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/services/light/turn_on",
      body: { entity_id: "light.kitchen", brightness: 200 },
    });
  });

  it("calls a service without data", () => {
    const request = buildRequest(
      homeAssistantConfig.parse({
        resource: "service",
        operation: "call",
        domain: "homeassistant",
        service: "reload_core_config",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/services/homeassistant/reload_core_config",
      body: undefined,
    });
  });

  it("gets many services", () => {
    const request = buildRequest(
      homeAssistantConfig.parse({ resource: "service", operation: "getMany" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/api/services" });
  });

  it("fires an event", () => {
    const request = buildRequest(
      homeAssistantConfig.parse({
        resource: "event",
        operation: "fire",
        eventType: "custom_event",
        eventData: '{"foo":"bar"}',
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/events/custom_event",
      body: { foo: "bar" },
    });
  });

  it("renders a template", () => {
    const request = buildRequest(
      homeAssistantConfig.parse({
        resource: "template",
        operation: "render",
        template: "{{ 1+1 }}",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/api/template",
      body: { template: "{{ 1+1 }}" },
    });
  });

  it("encodes path params", () => {
    const request = buildRequest(
      homeAssistantConfig.parse({ resource: "state", operation: "get", entityId: "light/kitchen" }),
    );
    assert.equal(request.path, "/api/states/light%2Fkitchen");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(homeAssistantConfig.parse({ resource: "state", operation: "get" })),
      /needs "entityId"/,
    );
    assert.throws(
      () =>
        buildRequest(
          homeAssistantConfig.parse({ resource: "service", operation: "call", domain: "light" }),
        ),
      /needs "service"/,
    );
    assert.throws(
      () =>
        buildRequest(
          homeAssistantConfig.parse({ resource: "event", operation: "fire", eventType: "" }),
        ),
      /needs "eventType"/,
    );
    assert.throws(
      () => buildRequest(homeAssistantConfig.parse({ resource: "template", operation: "render" })),
      /needs "template"/,
    );
  });
});

describe("home assistant network calls", () => {
  it("sends auth header and JSON body", async () => {
    const calls = mockFetch([{ body: { entity_id: "light.kitchen", state: "on" } }]);
    const result = await run({
      resource: "state",
      operation: "get",
      entityId: "light.kitchen",
    });

    assert.equal(calls[0]?.url, "http://ha.local:8123/api/states/light.kitchen");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0]).authorization, "Bearer ha-secret-token");
    assert.deepEqual(result, {
      port: "out",
      data: { entity_id: "light.kitchen", state: "on" },
    });
  });

  it("wraps arrays from getMany states", async () => {
    const calls = mockFetch([{ body: [{ entity_id: "light.kitchen", state: "on" }] }]);
    const result = await run({ resource: "state", operation: "getMany" });

    assert.equal(urlOf(calls[0]).pathname, "/api/states");
    assert.deepEqual(result, {
      port: "out",
      data: { items: [{ entity_id: "light.kitchen", state: "on" }] },
    });
  });

  it("calls a service and returns changed states", async () => {
    const calls = mockFetch([{ body: [{ entity_id: "light.kitchen", state: "on" }] }]);
    const result = await run({
      resource: "service",
      operation: "call",
      domain: "light",
      service: "turn_on",
      serviceData: '{"entity_id":"light.kitchen"}',
    });

    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(urlOf(calls[0]).pathname, "/api/services/light/turn_on");
    assert.deepEqual(bodyOf(calls[0]), { entity_id: "light.kitchen" });
    assert.deepEqual(result, {
      port: "out",
      data: { items: [{ entity_id: "light.kitchen", state: "on" }] },
    });
  });

  it("fires an event", async () => {
    const calls = mockFetch([{ body: { message: "Event fired." } }]);
    const result = await run({
      resource: "event",
      operation: "fire",
      eventType: "test_event",
      eventData: '{"x":1}',
    });
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(urlOf(calls[0]).pathname, "/api/events/test_event");
    assert.deepEqual(result, { port: "out", data: { message: "Event fired." } });
  });

  it("renders a template as text", async () => {
    const calls = mockFetch([{ text: "42" }]);
    const result = await run({
      resource: "template",
      operation: "render",
      template: "{{ 6*7 }}",
    });
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(urlOf(calls[0]).pathname, "/api/template");
    assert.deepEqual(result, { port: "out", data: { value: 42 } });
  });

  it("returns success for empty response", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({
      resource: "service",
      operation: "call",
      domain: "homeassistant",
      service: "reload_core_config",
    });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Home Assistant error shapes and status hints", async () => {
    mockFetch([{ status: 401, body: { message: "Invalid access token" } }]);
    await assert.rejects(
      run({ resource: "state", operation: "getMany" }),
      /Invalid access token|did not accept the access token/,
    );
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([{ status: 401, body: { message: "Invalid access token" } }]);
    await assert.rejects(
      callHomeAssistant(access, { method: "GET", path: "/api/states" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /ha-secret-token/);
        return true;
      },
    );
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "state", operation: "getMany" }, null),
      /needs a Home Assistant credential/,
    );
  });
});

describe("home assistant error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = homeAssistantErrorOf("GET /api/states", 404, { message: "Not found" }, "");
    assert.match(error.message, /Not found/);
    assert.doesNotMatch(error.message, /ha-secret-token/);
    assert.equal(error.status, 404);
  });
});
