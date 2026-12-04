// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  buildUrl,
  CLOUDINARY_CREDENTIAL,
  callCloudinary,
  cloudinaryAccess,
  cloudinaryErrorOf,
  encodePublicId,
} from "./api";
import { cloudinaryConfig } from "./config";
import { cloudinaryCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = {
  cloudName: "demo",
  apiKey: "123456",
  authHeader: `Basic ${Buffer.from("123456:super-secret", "utf8").toString("base64")}`,
};
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: CLOUDINARY_CREDENTIAL,
  data: { cloudName: "demo", apiKey: "123456", apiSecret: "super-secret" },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; headers?: Record<string, string>; text?: string };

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

const headersOf = (call: Call | undefined): Record<string, string> =>
  (call?.init.headers ?? {}) as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("cloudinary.asset");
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

describe("cloudinary config", () => {
  it("checks operation belongs to resource", () => {
    assert.equal(
      cloudinaryConfig.safeParse({ resource: "asset", operation: "nope" }).success,
      false,
    );
    assert.equal(
      cloudinaryConfig.safeParse({ resource: "asset", operation: "upload" }).success,
      false,
    );
    assert.equal(
      cloudinaryConfig.safeParse({
        resource: "asset",
        operation: "upload",
        file: "https://x.com/a.png",
      }).success,
      true,
    );
  });

  it("requires publicId for get and destroy", () => {
    assert.equal(
      cloudinaryConfig.safeParse({ resource: "asset", operation: "get" }).success,
      false,
    );
    assert.equal(
      cloudinaryConfig.safeParse({ resource: "asset", operation: "destroy" }).success,
      false,
    );
    assert.equal(
      cloudinaryConfig.safeParse({ resource: "asset", operation: "get", publicId: "a/b" }).success,
      true,
    );
  });

  it("rejects auto resource type for non-upload operations", () => {
    assert.equal(
      cloudinaryConfig.safeParse({
        resource: "asset",
        operation: "list",
        resourceType: "auto",
      }).success,
      false,
    );
  });

  it("has node and credential definitions", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["cloudinary.asset"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["cloudinary.api"],
    );
  });
});

describe("cloudinary credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => cloudinaryAccess(null), /needs a Cloudinary credential/);
    assert.throws(
      () =>
        cloudinaryAccess({
          type: CLOUDINARY_CREDENTIAL,
          data: { cloudName: "", apiKey: "k", apiSecret: "s" },
        }),
      /no "cloudName"/,
    );
    assert.throws(
      () =>
        cloudinaryAccess({
          type: CLOUDINARY_CREDENTIAL,
          data: { cloudName: "c", apiKey: "", apiSecret: "s" },
        }),
      /no "apiKey"/,
    );
    assert.throws(
      () =>
        cloudinaryAccess({
          type: CLOUDINARY_CREDENTIAL,
          data: { cloudName: "c", apiKey: "k", apiSecret: "" },
        }),
      /no "apiSecret"/,
    );
  });

  it("builds basic auth header without exposing secret in fields", () => {
    const resolved = cloudinaryAccess(credential);
    assert.equal(resolved.cloudName, "demo");
    assert.equal(resolved.apiKey, "123456");
    assert.equal(resolved.authHeader, access.authHeader);
    assert.equal("apiSecret" in resolved, false);
  });

  it("tests the credential with the documented endpoint", async () => {
    const calls = mockFetch([{ body: { resources: [] } }]);
    await cloudinaryCredential.test?.(credential as never);
    assert.equal(calls.length, 1);
    assert.equal(urlOf(calls[0]).pathname, "/v1_1/demo/resources/image");
    assert.equal(urlOf(calls[0]).searchParams.get("max_results"), "1");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(headersOf(calls[0]).authorization, access.authHeader);
  });
});

describe("cloudinary requests", () => {
  it("builds upload request as FormData", () => {
    const request = buildRequest(
      cloudinaryConfig.parse({
        resource: "asset",
        operation: "upload",
        resourceType: "image",
        file: "https://example.com/cat.png",
        publicId: "pets/cat",
        folder: "pets",
        tags: "cat,pet",
        overwrite: true,
        deliveryType: "upload",
      }),
    );
    assert.equal(request.method, "POST");
    assert.equal(request.path, "/image/upload");
    assert.ok(request.form instanceof FormData);
    assert.equal(request.form?.get("file"), "https://example.com/cat.png");
    assert.equal(request.form?.get("public_id"), "pets/cat");
    assert.equal(request.form?.get("folder"), "pets");
    assert.equal(request.form?.get("tags"), "cat,pet");
    assert.equal(request.form?.get("overwrite"), "true");
    assert.equal(request.form?.get("type"), "upload");
  });

  it("accepts fileUrl and fileBase64 aliases", () => {
    const byUrl = buildRequest(
      cloudinaryConfig.parse({
        resource: "asset",
        operation: "upload",
        fileUrl: "https://x.com/a.png",
      }),
    );
    assert.equal(byUrl.form?.get("file"), "https://x.com/a.png");

    const byBase64 = buildRequest(
      cloudinaryConfig.parse({
        resource: "asset",
        operation: "upload",
        fileBase64: "data:image/png;base64,AAAA",
      }),
    );
    assert.equal(byBase64.form?.get("file"), "data:image/png;base64,AAAA");
  });

  it("builds destroy request as FormData", () => {
    const request = buildRequest(
      cloudinaryConfig.parse({
        resource: "asset",
        operation: "destroy",
        resourceType: "video",
        deliveryType: "upload",
        publicId: "folder/clip",
        invalidate: true,
      }),
    );
    assert.equal(request.method, "POST");
    assert.equal(request.path, "/video/destroy");
    assert.equal(request.form?.get("public_id"), "folder/clip");
    assert.equal(request.form?.get("resource_type"), "video");
    assert.equal(request.form?.get("type"), "upload");
    assert.equal(request.form?.get("invalidate"), "true");
  });

  it("builds get request with encoded public ID", () => {
    const request = buildRequest(
      cloudinaryConfig.parse({
        resource: "asset",
        operation: "get",
        resourceType: "image",
        deliveryType: "upload",
        publicId: "folder/my image",
      }),
    );
    assert.equal(request.method, "GET");
    assert.equal(request.path, "/resources/image/upload/folder%2Fmy%20image");
  });

  it("builds list request with query params", () => {
    const request = buildRequest(
      cloudinaryConfig.parse({
        resource: "asset",
        operation: "list",
        resourceType: "raw",
        deliveryType: "upload",
        prefix: "docs/",
        maxResults: 25,
        nextCursor: "abc123",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/resources/raw/upload",
      query: { prefix: "docs/", max_results: 25, next_cursor: "abc123" },
      action: "list assets",
    });
  });
});

describe("cloudinary api", () => {
  it("builds URLs and encodes public IDs", () => {
    assert.equal(encodePublicId("folder/my image"), "folder%2Fmy%20image");
    assert.equal(
      buildUrl("demo", "/resources/image/upload", {
        prefix: "a/b",
        max_results: 1,
        next_cursor: undefined,
      }),
      "https://api.cloudinary.com/v1_1/demo/resources/image/upload?prefix=a%2Fb&max_results=1",
    );
  });

  it("formats Cloudinary errors without leaking secrets", () => {
    const error = cloudinaryErrorOf("upload the asset", 401, {
      error: { message: "Invalid credentials" },
    });
    assert.match(error.message, /Invalid credentials/);
    assert.match(error.message, /did not accept the credentials/);
    assert.doesNotMatch(error.message, /super-secret/);
    assert.equal(error.status, 401);
  });

  it("maps rate limit errors", () => {
    const error = cloudinaryErrorOf("list assets", 429, {
      error: { message: "Rate limit exceeded" },
    });
    assert.match(error.message, /rate limit reached/i);
    assert.equal(error.status, 429);
  });

  it("retries on 429 with retry-after", async () => {
    const calls = mockFetch([
      { status: 429, body: { error: { message: "Slow down" } }, headers: { "retry-after": "0" } },
      { body: { resources: [] } },
    ]);
    const data = await callCloudinary(
      access,
      { method: "GET", path: "/resources/image", action: "list assets" },
      options,
    );
    assert.deepEqual(data, { resources: [] });
    assert.equal(calls.length, 2);
  });

  it("never leaks the api secret in request errors", async () => {
    mockFetch([{ status: 401, body: { error: { message: "Bad key" } } }]);
    await assert.rejects(
      callCloudinary(
        access,
        { method: "GET", path: "/resources/image", action: "list assets" },
        options,
      ),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /super-secret/);
        assert.doesNotMatch(message, /Basic /);
        return true;
      },
    );
  });
});

describe("cloudinary node", () => {
  it("runs upload and returns response data", async () => {
    const calls = mockFetch([
      {
        body: {
          public_id: "pets/cat",
          secure_url: "https://res.cloudinary.com/demo/image/upload/pets/cat.png",
          resource_type: "image",
        },
      },
    ]);
    const result = await run({
      resource: "asset",
      operation: "upload",
      file: "https://example.com/cat.png",
      publicId: "pets/cat",
    });
    assert.equal(calls.length, 1);
    assert.equal(urlOf(calls[0]).toString(), "https://api.cloudinary.com/v1_1/demo/image/upload");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, access.authHeader);
    const form = calls[0]?.init.body as FormData;
    assert.ok(form instanceof FormData);
    assert.equal(form.get("file"), "https://example.com/cat.png");
    assert.equal(form.get("public_id"), "pets/cat");
    assert.deepEqual(result, {
      port: "out",
      data: {
        public_id: "pets/cat",
        secure_url: "https://res.cloudinary.com/demo/image/upload/pets/cat.png",
        resource_type: "image",
      },
    });
  });

  it("runs get, list, and destroy", async () => {
    const calls = mockFetch([
      { body: { public_id: "a/b", resource_type: "image" } },
      { body: { resources: [{ public_id: "a/b" }], next_cursor: "nxt" } },
      { body: { result: "ok" } },
    ]);

    assert.deepEqual(await run({ resource: "asset", operation: "get", publicId: "a/b" }), {
      port: "out",
      data: { public_id: "a/b", resource_type: "image" },
    });
    assert.deepEqual(
      await run({
        resource: "asset",
        operation: "list",
        prefix: "a/",
        maxResults: 5,
        nextCursor: "cur",
      }),
      { port: "out", data: { resources: [{ public_id: "a/b" }], next_cursor: "nxt" } },
    );
    assert.deepEqual(
      await run({ resource: "asset", operation: "destroy", publicId: "a/b", invalidate: true }),
      {
        port: "out",
        data: { result: "ok" },
      },
    );

    assert.equal(urlOf(calls[0]).pathname, "/v1_1/demo/resources/image/upload/a%2Fb");
    assert.equal(urlOf(calls[1]).pathname, "/v1_1/demo/resources/image/upload");
    assert.equal(urlOf(calls[1]).searchParams.get("prefix"), "a/");
    assert.equal(urlOf(calls[1]).searchParams.get("max_results"), "5");
    assert.equal(urlOf(calls[1]).searchParams.get("next_cursor"), "cur");
    assert.equal(urlOf(calls[2]).pathname, "/v1_1/demo/image/destroy");
    const destroyForm = calls[2]?.init.body as FormData;
    assert.equal(destroyForm.get("public_id"), "a/b");
    assert.equal(destroyForm.get("invalidate"), "true");
  });

  it("fails without a credential", async () => {
    await assert.rejects(
      run({ resource: "asset", operation: "list" }, null),
      /needs a Cloudinary credential/,
    );
  });

  it("surfaces Cloudinary API errors", async () => {
    mockFetch([{ status: 404, body: { error: { message: "Resource not found" } } }]);
    await assert.rejects(
      run({ resource: "asset", operation: "get", publicId: "missing" }),
      /Resource not found.*could not find the requested resource/,
    );
  });
});
