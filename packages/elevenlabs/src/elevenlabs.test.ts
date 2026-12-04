// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callElevenLabs, ELEVENLABS_CREDENTIAL, elevenLabsAccess, elevenLabsErrorOf } from "./api";
import { elevenLabsConfig } from "./config";
import { elevenLabsCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: ELEVENLABS_CREDENTIAL,
  data: { apiKey: "xi-secret-key", baseUrl: "https://api.elevenlabs.io" },
};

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

function mockBinaryFetch(
  answers: Array<{
    bytes?: Uint8Array;
    status?: number;
    body?: unknown;
    headers?: Record<string, string>;
  }>,
  calls: Call[] = [],
) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? {};
    if (answer.status && answer.status >= 400) {
      return new Response(JSON.stringify(answer.body ?? {}), {
        status: answer.status,
        headers: { "content-type": "application/json", ...(answer.headers ?? {}) },
      });
    }
    return new Response(answer.bytes ?? new Uint8Array([1, 2, 3]), {
      status: answer.status ?? 200,
      headers: { "content-type": "audio/mpeg", ...(answer.headers ?? {}) },
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("elevenlabs.api.node");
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

describe("elevenlabs config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      elevenLabsConfig.safeParse({ resource: "model", operation: "generate" }).success,
      false,
    );
    assert.equal(
      elevenLabsConfig.safeParse({ resource: "textToSpeech", operation: "generate" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["elevenlabs.api.node"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["elevenlabs.api"],
    );
  });
});

describe("elevenlabs credential", () => {
  it("needs the right type and an API key", () => {
    assert.throws(() => elevenLabsAccess(null), /needs an ElevenLabs API credential/);
    assert.throws(
      () => elevenLabsAccess({ type: ELEVENLABS_CREDENTIAL, data: { apiKey: " " } }),
      /no "apiKey"/,
    );
  });

  it("normalizes the base URL and defaults it", () => {
    assert.deepEqual(
      elevenLabsAccess({
        type: ELEVENLABS_CREDENTIAL,
        data: { apiKey: " key ", baseUrl: "https://api.elevenlabs.io/" },
      }),
      { apiKey: "key", baseUrl: "https://api.elevenlabs.io" },
    );
    assert.deepEqual(
      elevenLabsAccess({
        type: ELEVENLABS_CREDENTIAL,
        data: { apiKey: "key" },
      }),
      { apiKey: "key", baseUrl: "https://api.elevenlabs.io" },
    );
  });

  it("rejects an invalid base URL", () => {
    assert.throws(
      () =>
        elevenLabsAccess({
          type: ELEVENLABS_CREDENTIAL,
          data: { apiKey: "key", baseUrl: "not a url" },
        }),
      /invalid "baseUrl"/,
    );
  });

  it("tests the key with the models endpoint", async () => {
    const calls = mockFetch([{ body: [] }]);
    await elevenLabsCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v1/models");
    assert.equal(headersOf(calls[0])["xi-api-key"], "xi-secret-key");
    assert.equal(headersOf(calls[0]).authorization, undefined);
  });

  it("fails the test with the ElevenLabs message", async () => {
    mockFetch([
      { status: 401, body: { detail: { status: "invalid_api_key", message: "Invalid API key" } } },
    ]);
    await assert.rejects(
      Promise.resolve(elevenLabsCredential.test?.(credential as never)),
      /Invalid API key.*ElevenLabs did not accept the API key/,
    );
  });
});

describe("elevenlabs requests", () => {
  it("builds a text-to-speech generate request", () => {
    const request = buildRequest(
      elevenLabsConfig.parse({
        resource: "textToSpeech",
        operation: "generate",
        voiceId: "voice123",
        text: "Hello world",
        modelId: "eleven_multilingual_v2",
        outputFormat: "mp3_44100_128",
        voiceSettings: { stability: 0.5, similarity_boost: 0.75 },
        languageCode: "en",
        seed: 42,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/v1/text-to-speech/voice123",
      query: { output_format: "mp3_44100_128" },
      body: {
        text: "Hello world",
        model_id: "eleven_multilingual_v2",
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
        language_code: "en",
        seed: 42,
      },
    });
  });

  it("builds a voice list request", () => {
    const request = buildRequest(
      elevenLabsConfig.parse({
        resource: "voice",
        operation: "list",
        search: "Rachel",
        pageSize: 10,
        nextPageToken: "next-token",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/v2/voices",
      query: { page_size: 10, next_page_token: "next-token", search: "Rachel" },
    });
  });

  it("builds a voice get request", () => {
    const request = buildRequest(
      elevenLabsConfig.parse({ resource: "voice", operation: "get", voiceId: "voice123" }),
    );
    assert.deepEqual(request, { method: "GET", path: "/v1/voices/voice123" });
  });

  it("builds a model list request", () => {
    const request = buildRequest(elevenLabsConfig.parse({ resource: "model", operation: "list" }));
    assert.deepEqual(request, { method: "GET", path: "/v1/models" });
  });

  it("encodes voice IDs in path", () => {
    const request = buildRequest(
      elevenLabsConfig.parse({ resource: "voice", operation: "get", voiceId: "a/b c" }),
    );
    assert.equal(request.path, "/v1/voices/a%2Fb%20c");
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () =>
        buildRequest(
          elevenLabsConfig.parse({ resource: "textToSpeech", operation: "generate", voiceId: "v" }),
        ),
      /needs "text"/,
    );
    assert.throws(
      () => buildRequest(elevenLabsConfig.parse({ resource: "voice", operation: "get" })),
      /needs "voiceId"/,
    );
  });
});

describe("elevenlabs node", () => {
  it("generates speech as binary", async () => {
    const bytes = new Uint8Array([255, 227, 24, 196]);
    const calls = mockBinaryFetch([
      {
        bytes,
        headers: {
          "content-type": "audio/mpeg",
          "request-id": "req-1",
          "history-item-id": "hist-1",
          "character-cost": "12",
        },
      },
    ]);
    const result = await run({
      resource: "textToSpeech",
      operation: "generate",
      voiceId: "voice123",
      text: "Hello",
      modelId: "eleven_multilingual_v2",
      outputFormat: "mp3_44100_128",
      outputProperty: "audio",
    });
    assert.equal(result.port, "out");
    const data = result.data as Record<string, unknown>;
    const binary = data.binary as Record<
      string,
      { data: string; mimeType: string; fileName: string }
    >;
    assert.deepEqual(Object.keys(binary), ["audio"]);
    const audio = binary.audio;
    assert.ok(audio);
    assert.equal(audio.mimeType, "audio/mpeg");
    assert.equal(audio.fileName, "speech.mp3");
    assert.equal(audio.data, Buffer.from(bytes).toString("base64"));
    assert.equal(data.requestId, "req-1");
    assert.equal(data.historyItemId, "hist-1");
    assert.equal(data.characterCost, 12);
    assert.equal(data.outputFormat, "mp3_44100_128");
    assert.equal(data.size, 4);
    assert.equal(urlOf(calls[0]).pathname, "/v1/text-to-speech/voice123");
    assert.equal(urlOf(calls[0]).searchParams.get("output_format"), "mp3_44100_128");
    assert.deepEqual(bodyOf(calls[0]), { text: "Hello", model_id: "eleven_multilingual_v2" });
    assert.equal(headersOf(calls[0])["xi-api-key"], "xi-secret-key");
  });

  it("reports TTS API errors without leaking the key", async () => {
    mockBinaryFetch([
      {
        status: 422,
        body: { detail: { status: "invalid_voice", message: "Voice not found" } },
      },
    ]);
    await assert.rejects(
      run({
        resource: "textToSpeech",
        operation: "generate",
        voiceId: "bad",
        text: "Hello",
      }),
      (error: unknown) => {
        assert.match(String(error), /Voice not found/);
        assert.doesNotMatch(String(error), /xi-secret-key/);
        return true;
      },
    );
  });

  it("lists voices and paginates when returnAll is true", async () => {
    const calls = mockFetch([
      {
        body: {
          voices: [{ voice_id: "v1" }],
          has_more: true,
          total_count: 2,
          next_page_token: "t2",
        },
      },
      {
        body: {
          voices: [{ voice_id: "v2" }],
          has_more: false,
          total_count: 2,
          next_page_token: null,
        },
      },
    ]);
    const result = await run({
      resource: "voice",
      operation: "list",
      returnAll: true,
      search: "test",
    });
    const data = result.data as Record<string, unknown>;
    assert.deepEqual(data.voices, [{ voice_id: "v1" }, { voice_id: "v2" }]);
    assert.equal(data.has_more, false);
    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[0]).searchParams.get("search"), "test");
    assert.equal(urlOf(calls[1]).searchParams.get("next_page_token"), "t2");
  });

  it("lists voices with limit when returnAll is false", async () => {
    mockFetch([
      {
        body: {
          voices: [{ voice_id: "v1" }, { voice_id: "v2" }, { voice_id: "v3" }],
          has_more: true,
          total_count: 3,
          next_page_token: "t2",
        },
      },
    ]);
    const result = await run({
      resource: "voice",
      operation: "list",
      returnAll: false,
      limit: 2,
    });
    const data = result.data as Record<string, unknown>;
    assert.deepEqual(data.voices, [{ voice_id: "v1" }, { voice_id: "v2" }]);
    assert.equal(data.has_more, true);
  });

  it("gets a voice", async () => {
    const calls = mockFetch([{ body: { voice_id: "v1", name: "Rachel" } }]);
    const result = await run({ resource: "voice", operation: "get", voiceId: "v1" });
    assert.deepEqual(result.data, { voice_id: "v1", name: "Rachel" });
    assert.equal(urlOf(calls[0]).pathname, "/v1/voices/v1");
  });

  it("lists models", async () => {
    const calls = mockFetch([{ body: [{ model_id: "m1" }, { model_id: "m2" }] }]);
    const result = await run({ resource: "model", operation: "list" });
    assert.deepEqual(result.data, [{ model_id: "m1" }, { model_id: "m2" }]);
    assert.equal(urlOf(calls[0]).pathname, "/v1/models");
  });

  it("rejects unknown operations through config validation", () => {
    assert.equal(
      elevenLabsConfig.safeParse({ resource: "voice", operation: "delete" }).success,
      false,
    );
  });
});

describe("elevenlabs api errors", () => {
  it("formats detail messages", () => {
    const error = elevenLabsErrorOf("GET /v1/voices", 404, {
      detail: { status: "voice_not_found", message: "Voice not found" },
    });
    assert.match(error.message, /Voice not found/);
    assert.match(error.message, /could not find the requested resource/);
    assert.equal(error.status, 404);
  });

  it("does not leak the API key", async () => {
    mockFetch([{ status: 401, body: { detail: "bad key" } }]);
    await assert.rejects(
      callElevenLabs(
        { apiKey: "xi-secret-key", baseUrl: "https://api.elevenlabs.io" },
        { method: "GET", path: "/v1/models" },
        options,
      ),
      (error: unknown) => {
        assert.doesNotMatch(String(error), /xi-secret-key/);
        return true;
      },
    );
  });
});
