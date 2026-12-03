// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callOpenWeather, openWeatherAccess, openWeatherErrorOf } from "./api";
import { openWeatherConfig } from "./config";
import { openWeatherCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: "openweather.apiKey", data: { apiKey: "ow_secret-key" } };

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number };

function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const text = answer.body === undefined ? "" : JSON.stringify(answer.body);
    return new Response(text, { status: answer.status ?? 200 });
  });
  return calls;
}

const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("openweather.api");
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

const build = (config: Record<string, unknown>) => buildRequest(openWeatherConfig.parse(config));

afterEach(() => mock.restoreAll());

describe("openweather config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      openWeatherConfig.safeParse({ resource: "currentWeather", operation: "direct" }).success,
      false,
    );
    assert.equal(
      openWeatherConfig.safeParse({ resource: "geocoding", operation: "get" }).success,
      false,
    );
    assert.equal(
      openWeatherConfig.safeParse({ resource: "geocoding", operation: "direct" }).success,
      true,
    );
  });

  it("has the node, the credential, and no trigger", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["openweather.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["openweather.apiKey"],
    );
  });
});

describe("openweather credential", () => {
  it("needs the right type and a key", () => {
    assert.throws(() => openWeatherAccess(null), /needs an OpenWeather credential/);
    assert.throws(
      () => openWeatherAccess({ type: "openweather.apiKey", data: { apiKey: " " } }),
      /no "apiKey"/,
    );
    assert.throws(
      () =>
        openWeatherAccess({
          type: "openweather.apiKey",
          data: { apiKey: "k", baseUrl: "ftp://x" },
        }),
      /must start with http/,
    );
  });

  it("uses the default and a custom base URL", () => {
    assert.equal(openWeatherAccess(credential).baseUrl, "https://api.openweathermap.org");
    assert.equal(
      openWeatherAccess({
        type: "openweather.apiKey",
        data: { apiKey: "k", baseUrl: "https://proxy.example.com/" },
      }).baseUrl,
      "https://proxy.example.com",
    );
  });

  it("tests the key with geocoding direct", async () => {
    const calls = mockFetch([{ body: [{ name: "London" }] }]);
    await openWeatherCredential.test?.({
      type: "openweather.apiKey",
      data: { apiKey: "k", baseUrl: "https://proxy.example.com" },
    } as never);
    assert.equal(urlOf(calls[0]).origin, "https://proxy.example.com");
    assert.equal(urlOf(calls[0]).pathname, "/geo/1.0/direct");
    assert.equal(urlOf(calls[0]).searchParams.get("q"), "London");
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "1");
    assert.equal(urlOf(calls[0]).searchParams.get("appid"), "k");
  });

  it("fails the test with the OpenWeather message", async () => {
    mockFetch([{ status: 401, body: { cod: 401, message: "Invalid API key" } }]);
    await assert.rejects(
      Promise.resolve(openWeatherCredential.test?.(credential as never)),
      /Invalid API key.*did not accept the API key/,
    );
  });

  it("never shows the key in an error", () => {
    const error = openWeatherErrorOf(
      "GET /data/2.5/weather",
      401,
      { message: "bad key ow_secret-key" },
      "ow_secret-key",
    );
    assert.doesNotMatch(error.message, /ow_secret-key/);
    assert.match(error.message, /\[redacted\]/);
    assert.equal(error.status, 401);
  });
});

describe("openweather requests", () => {
  it("current weather by city", () => {
    const call = build({
      resource: "currentWeather",
      operation: "get",
      locationMode: "city",
      q: "London,GB",
      units: "metric",
      lang: "en",
    });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/data/2.5/weather");
    assert.deepEqual(call.query, { q: "London,GB", units: "metric", lang: "en" });
  });

  it("current weather by coordinates", () => {
    const call = build({
      resource: "currentWeather",
      operation: "get",
      locationMode: "coordinates",
      lat: 51.5074,
      lon: -0.1278,
      units: "imperial",
    });
    assert.equal(call.path, "/data/2.5/weather");
    assert.deepEqual(call.query, {
      lat: 51.5074,
      lon: -0.1278,
      units: "imperial",
      lang: undefined,
    });
  });

  it("current weather by zip", () => {
    const call = build({
      resource: "currentWeather",
      operation: "get",
      locationMode: "zip",
      zip: "94040,US",
      units: "standard",
    });
    assert.equal(call.path, "/data/2.5/weather");
    assert.deepEqual(call.query, { zip: "94040,US", units: "standard", lang: undefined });
  });

  it("forecast by city", () => {
    const call = build({
      resource: "forecast",
      operation: "get",
      locationMode: "city",
      q: "Paris,FR",
      units: "metric",
    });
    assert.equal(call.path, "/data/2.5/forecast");
    assert.deepEqual(call.query, { q: "Paris,FR", units: "metric", lang: undefined });
  });

  it("geocoding direct", () => {
    const call = build({
      resource: "geocoding",
      operation: "direct",
      q: "London",
      limit: 3,
    });
    assert.equal(call.path, "/geo/1.0/direct");
    assert.deepEqual(call.query, { q: "London", limit: 3 });
  });

  it("geocoding reverse", () => {
    const call = build({
      resource: "geocoding",
      operation: "reverse",
      lat: 51.5074,
      lon: -0.1278,
    });
    assert.equal(call.path, "/geo/1.0/reverse");
    assert.deepEqual(call.query, { lat: 51.5074, lon: -0.1278 });
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => build({ resource: "currentWeather", operation: "get", locationMode: "city" }),
      /needs "q"/,
    );
    assert.throws(
      () =>
        build({
          resource: "currentWeather",
          operation: "get",
          locationMode: "coordinates",
          lat: 1,
        }),
      /needs "lon"/,
    );
    assert.throws(
      () => build({ resource: "geocoding", operation: "reverse", lat: 1 }),
      /needs "lon"/,
    );
  });
});

describe("openweather network calls", () => {
  it("sends appid and query params", async () => {
    const calls = mockFetch([{ body: { weather: [] } }]);
    await callOpenWeather(
      { apiKey: "k", baseUrl: "https://api.openweathermap.org" },
      { method: "GET", path: "/data/2.5/weather", query: { q: "London", units: "metric" } },
      options,
    );
    assert.equal(urlOf(calls[0]).origin, "https://api.openweathermap.org");
    assert.equal(urlOf(calls[0]).pathname, "/data/2.5/weather");
    assert.equal(urlOf(calls[0]).searchParams.get("q"), "London");
    assert.equal(urlOf(calls[0]).searchParams.get("units"), "metric");
    assert.equal(urlOf(calls[0]).searchParams.get("appid"), "k");
    assert.equal(calls[0]?.init.method, "GET");
  });

  it("runs current weather", async () => {
    const calls = mockFetch([{ body: { name: "London", main: { temp: 12 } } }]);
    const result = await run({
      resource: "currentWeather",
      operation: "get",
      locationMode: "city",
      q: "London,GB",
      units: "metric",
    });
    assert.deepEqual(result, { port: "out", data: { name: "London", main: { temp: 12 } } });
    assert.equal(urlOf(calls[0]).pathname, "/data/2.5/weather");
    assert.equal(urlOf(calls[0]).searchParams.get("q"), "London,GB");
    assert.equal(urlOf(calls[0]).searchParams.get("units"), "metric");
    assert.equal(urlOf(calls[0]).searchParams.get("appid"), "ow_secret-key");
  });

  it("runs forecast", async () => {
    const calls = mockFetch([{ body: { list: [{ dt: 1 }] } }]);
    const result = await run({
      resource: "forecast",
      operation: "get",
      locationMode: "coordinates",
      lat: 48.8566,
      lon: 2.3522,
      units: "metric",
    });
    assert.deepEqual(result, { port: "out", data: { list: [{ dt: 1 }] } });
    assert.equal(urlOf(calls[0]).pathname, "/data/2.5/forecast");
    assert.equal(urlOf(calls[0]).searchParams.get("lat"), "48.8566");
    assert.equal(urlOf(calls[0]).searchParams.get("lon"), "2.3522");
  });

  it("runs geocoding direct and returns array", async () => {
    const calls = mockFetch([{ body: [{ name: "London", lat: 51.5, lon: -0.1 }] }]);
    const result = await run({
      resource: "geocoding",
      operation: "direct",
      q: "London",
      limit: 5,
    });
    assert.deepEqual(result, { port: "out", data: [{ name: "London", lat: 51.5, lon: -0.1 }] });
    assert.equal(urlOf(calls[0]).pathname, "/geo/1.0/direct");
    assert.equal(urlOf(calls[0]).searchParams.get("q"), "London");
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "5");
  });

  it("runs geocoding reverse", async () => {
    const calls = mockFetch([{ body: [{ name: "London" }] }]);
    const result = await run({
      resource: "geocoding",
      operation: "reverse",
      lat: 51.5074,
      lon: -0.1278,
    });
    assert.deepEqual(result, { port: "out", data: [{ name: "London" }] });
    assert.equal(urlOf(calls[0]).pathname, "/geo/1.0/reverse");
    assert.equal(urlOf(calls[0]).searchParams.get("lat"), "51.5074");
    assert.equal(urlOf(calls[0]).searchParams.get("lon"), "-0.1278");
  });

  it("maps errors and never leaks the key", async () => {
    mockFetch([{ status: 401, body: { cod: 401, message: "Invalid API key" } }]);
    await assert.rejects(
      run({ resource: "currentWeather", operation: "get", locationMode: "city", q: "London" }),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.match(message, /did not accept the API key/);
        assert.doesNotMatch(message, /ow_secret-key/);
        return true;
      },
    );
  });

  it("redacts key from fetch error messages", async () => {
    mock.method(globalThis, "fetch", async () => {
      throw new Error(
        "GET https://api.openweathermap.org/data/2.5/weather?appid=ow_secret-key failed",
      );
    });
    await assert.rejects(
      run({ resource: "currentWeather", operation: "get", locationMode: "city", q: "London" }),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /ow_secret-key/);
        assert.match(message, /\[redacted\]/);
        return true;
      },
    );
  });

  it("fails without a credential of the right type", async () => {
    await assert.rejects(
      run(
        { resource: "currentWeather", operation: "get", locationMode: "city", q: "London" },
        null,
      ),
      /needs an OpenWeather credential/,
    );
  });
});
