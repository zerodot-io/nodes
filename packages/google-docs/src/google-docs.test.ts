// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  clearTokenCache,
  DOCS_SCOPE,
  docsError,
  parseServiceAccountKey,
  serviceAccountToken,
  signJwt,
  TOKEN_URL,
} from "./api";
import { docsConfig } from "./config";
import { credentialTypes, nodes } from "./index";
import {
  batchUpdateRequest,
  createDocumentRequest,
  getDocumentRequest,
  insertTextRequest,
  parseDocumentId,
  replaceAllTextRequest,
} from "./request";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const KEY = {
  client_email: "bot@p.iam.gserviceaccount.com",
  private_key: PEM,
  private_key_id: "k1",
};
const KEY_JSON = JSON.stringify({ type: "service_account", ...KEY });

const signal = new AbortController().signal;
type Cred = { type: string; data: Record<string, unknown> };
const oauth: Cred = { type: "google_docs.oauth2", data: { accessToken: "ya29.secret" } };
const ID = "1AbC-d_E";

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number };

function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? {};
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): Record<string, unknown> =>
  JSON.parse(String(call?.init.body));

const node = (): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === "google_docs.api");
  if (!found) throw new Error("no node");
  return found;
};

const run = async (config: Record<string, unknown>, input: unknown = null, credential = oauth) => {
  const definition = node();
  return await definition.run({
    config: definition.config.parse(config),
    input,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

beforeEach(() => clearTokenCache());
afterEach(() => mock.restoreAll());

const decode = (part: string | undefined) =>
  JSON.parse(Buffer.from(part ?? "", "base64url").toString("utf8"));

describe("service account", () => {
  it("signs an RS256 JWT with the right claims", () => {
    const jwt = signJwt(KEY, 1_700_000_000_000);
    const [header, claims, signature] = jwt.split(".");
    assert.deepEqual(decode(header), { alg: "RS256", typ: "JWT", kid: "k1" });
    assert.deepEqual(decode(claims), {
      iss: KEY.client_email,
      scope: DOCS_SCOPE,
      aud: TOKEN_URL,
      iat: 1_700_000_000,
      exp: 1_700_003_600,
    });
    const valid = createVerify("RSA-SHA256")
      .update(`${header}.${claims}`)
      .verify(publicKey, Buffer.from(signature ?? "", "base64url"));
    assert.equal(valid, true);
  });

  it("rejects a key without the fields", () => {
    assert.throws(() => parseServiceAccountKey("{}"), /client_email/);
    assert.throws(() => parseServiceAccountKey("nope"), /not valid JSON/);
    assert.equal(parseServiceAccountKey(KEY_JSON).client_email, KEY.client_email);
  });

  it("exchanges the JWT and caches the token until near its end", async () => {
    const calls = mockFetch([
      { body: { access_token: "t1", expires_in: 3600 } },
      { body: { access_token: "t2", expires_in: 3600 } },
    ]);
    let now = 1_000_000;
    const clock = { now: () => now };
    assert.equal(await serviceAccountToken(KEY, clock), "t1");
    now += 3_000_000;
    assert.equal(await serviceAccountToken(KEY, clock), "t1");
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.url, TOKEN_URL);
    const form = new URLSearchParams(String(calls[0]?.init.body));
    assert.equal(form.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
    assert.equal(form.get("assertion")?.split(".").length, 3);
    now += 560_000;
    assert.equal(await serviceAccountToken(KEY, clock), "t2");
    assert.equal(calls.length, 2);
  });

  it("gives the error of the token endpoint", async () => {
    mockFetch([{ status: 400, body: { error: "invalid_grant", error_description: "Bad JWT" } }]);
    await assert.rejects(serviceAccountToken(KEY), /\(400\): Bad JWT/);
  });
});

describe("credentials", () => {
  it("has a Google OAuth2 preset with offline access and docs scope", () => {
    const oauth2 = credentialTypes[0]?.oauth2;
    assert.ok(oauth2 && typeof oauth2 === "object");
    assert.deepEqual(oauth2.scopes, [DOCS_SCOPE]);
    assert.equal(oauth2.authQuery?.access_type, "offline");
  });

  it("checks the service account key", () => {
    const fields = credentialTypes[1]?.fields;
    assert.equal(fields?.safeParse({ serviceAccountKey: KEY_JSON }).success, true);
    assert.equal(fields?.safeParse({ serviceAccountKey: "{}" }).success, false);
  });

  it("accepts a 404 or 400 during credential test", async () => {
    for (const status of [404, 400]) {
      mock.restoreAll();
      clearTokenCache();
      const calls = mockFetch([{ status, body: { error: { message: "not found" } } }]);
      const test = credentialTypes[0]?.test;
      assert.ok(test);
      await test({
        type: "google_docs.oauth2",
        data: { accessToken: "ya29.secret" },
      } as never);
      assert.match(calls[0]?.url ?? "", /\/v1\/documents\/zerodot-credential-test\?/);
      const url = new URL(calls[0]?.url ?? "");
      assert.equal(url.searchParams.get("fields"), "documentId");
    }
  });

  it("rejects a real credential failure", async () => {
    mockFetch([{ status: 403, body: { error: { message: "nope", status: "PERMISSION_DENIED" } } }]);
    const test = credentialTypes[0]?.test;
    assert.ok(test);
    await assert.rejects(
      test({ type: "google_docs.oauth2", data: { accessToken: "ya29.secret" } } as never),
      /PERMISSION_DENIED/,
    );
  });
});

describe("helpers", () => {
  it("reads the document ID from a URL or an ID", () => {
    const url = `https://docs.google.com/document/d/${ID}/edit`;
    assert.equal(parseDocumentId(url), ID);
    assert.equal(parseDocumentId(` ${ID} `), ID);
    assert.throws(() => parseDocumentId("https://example.com/x y"), /not a document/);
    assert.throws(() => parseDocumentId(""), /documentId/);
  });

  it("maps Google errors", () => {
    const error = docsError(
      403,
      {
        error: {
          code: 403,
          message: "The caller does not have permission",
          status: "PERMISSION_DENIED",
        },
      },
      "get the document",
    );
    assert.match(error.message, /could not get the document \(403 PERMISSION_DENIED\): The caller/);
    assert.match(error.message, /Share the document/);
    assert.match(docsError(500, null, "x").message, /\(500\): no message/);
  });
});

describe("request building", () => {
  it("builds create requests", () => {
    assert.deepEqual(createDocumentRequest("Plan"), {
      method: "POST",
      path: "",
      body: { title: "Plan" },
      action: "create the document",
    });
    assert.deepEqual(createDocumentRequest(undefined), {
      method: "POST",
      path: "",
      body: {},
      action: "create the document",
    });
  });

  it("builds get requests", () => {
    const request = getDocumentRequest(ID, {
      includeTabsContent: true,
      suggestionsViewMode: "PREVIEW_WITHOUT_SUGGESTIONS",
    });
    assert.equal(request.method, "GET");
    assert.equal(request.path, `/${ID}`);
    assert.deepEqual(request.query, {
      suggestionsViewMode: "PREVIEW_WITHOUT_SUGGESTIONS",
      includeTabsContent: "true",
    });
  });

  it("builds insertText requests for end and index", () => {
    const end = insertTextRequest(ID, {
      text: "Hello",
      insertMode: "end",
      segmentId: "body",
      tabId: "t1",
    });
    assert.deepEqual(bodyOf({ init: { body: JSON.stringify(end.body) } } as Call), {
      requests: [
        { insertText: { text: "Hello", endOfSegmentLocation: { segmentId: "body", tabId: "t1" } } },
      ],
    });

    const atIndex = insertTextRequest(ID, { text: "Hi", insertMode: "index", index: 5 });
    assert.deepEqual(bodyOf({ init: { body: JSON.stringify(atIndex.body) } } as Call), {
      requests: [{ insertText: { text: "Hi", location: { index: 5 } } }],
    });
  });

  it("builds replaceAllText requests", () => {
    const request = replaceAllTextRequest(ID, {
      searchText: "old",
      replaceText: "new",
      matchCase: true,
    });
    assert.deepEqual(bodyOf({ init: { body: JSON.stringify(request.body) } } as Call), {
      requests: [
        {
          replaceAllText: {
            replaceText: "new",
            containsText: { text: "old", matchCase: true },
          },
        },
      ],
    });
  });

  it("builds batchUpdate requests", () => {
    const requests = [{ insertText: { text: "A", endOfSegmentLocation: {} } }];
    assert.deepEqual(batchUpdateRequest(ID, requests), {
      method: "POST",
      path: `/${ID}:batchUpdate`,
      body: { requests },
      action: "update the document",
    });
  });
});

describe("config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(docsConfig.safeParse({ resource: "document", operation: "nope" }).success, false);
    assert.equal(docsConfig.safeParse({ resource: "document", operation: "get" }).success, true);
  });

  it("requires requests for batchUpdate", () => {
    const result = docsConfig.safeParse({
      resource: "document",
      operation: "batchUpdate",
      documentId: ID,
      requests: [],
    });
    assert.equal(result.success, false);
  });

  it("has a label and a hint for each option of each select", () => {
    for (const [name, field] of Object.entries(docsConfig.shape)) {
      let inner: z.ZodType = field;
      const meta = field.meta() ?? {};
      while (inner instanceof z.ZodDefault || inner instanceof z.ZodOptional) {
        inner = inner.unwrap() as z.ZodType;
      }
      if (!(inner instanceof z.ZodEnum)) continue;
      const labels = (meta.labels ?? {}) as Record<string, string>;
      const hints = (meta.hints ?? {}) as Record<string, string>;
      for (const option of inner.options) {
        assert.ok(labels[String(option)], `${name}.${String(option)} has no label`);
        assert.ok(hints[String(option)], `${name}.${String(option)} has no hint`);
      }
    }
  });
});

describe("node", () => {
  it("creates a document", async () => {
    const calls = mockFetch([{ body: { documentId: "doc1", title: "Plan" } }]);
    const result = await run({ resource: "document", operation: "create", title: "Plan" });
    assert.deepEqual(result, { port: "out", data: { documentId: "doc1", title: "Plan" } });
    assert.equal(calls[0]?.url, "https://docs.googleapis.com/v1/documents");
    assert.deepEqual(bodyOf(calls[0]), { title: "Plan" });
  });

  it("gets a document", async () => {
    const calls = mockFetch([{ body: { documentId: ID } }]);
    await run({
      operation: "get",
      documentId: `https://docs.google.com/document/d/${ID}/edit`,
      includeTabsContent: true,
      suggestionsViewMode: "SUGGESTIONS_INLINE",
    });
    const url = new URL(calls[0]?.url ?? "");
    assert.equal(url.pathname, `/v1/documents/${ID}`);
    assert.equal(url.searchParams.get("includeTabsContent"), "true");
    assert.equal(url.searchParams.get("suggestionsViewMode"), "SUGGESTIONS_INLINE");
  });

  it("inserts text at end of segment", async () => {
    const calls = mockFetch([{ body: { documentId: ID, replies: [{}] } }]);
    await run({
      operation: "insertText",
      documentId: ID,
      text: "Hello",
      insertMode: "end",
      tabId: "t1",
    });
    assert.match(calls[0]?.url ?? "", /:batchUpdate$/);
    assert.deepEqual(bodyOf(calls[0]), {
      requests: [{ insertText: { text: "Hello", endOfSegmentLocation: { tabId: "t1" } } }],
    });
  });

  it("replaces all text", async () => {
    const calls = mockFetch([
      { body: { documentId: ID, replies: [{ replaceAllText: { occurrencesChanged: 2 } }] } },
    ]);
    const result = await run({
      operation: "replaceAllText",
      documentId: ID,
      searchText: "old",
      replaceText: "new",
      matchCase: true,
    });
    assert.deepEqual(bodyOf(calls[0]), {
      requests: [
        {
          replaceAllText: {
            replaceText: "new",
            containsText: { text: "old", matchCase: true },
          },
        },
      ],
    });
    assert.deepEqual(result, {
      port: "out",
      data: { documentId: ID, replies: [{ replaceAllText: { occurrencesChanged: 2 } }] },
    });
  });

  it("runs batchUpdate requests", async () => {
    const requests = [{ insertText: { text: "A", endOfSegmentLocation: {} } }];
    const calls = mockFetch([{ body: { documentId: ID, replies: [{}] } }]);
    await run({ operation: "batchUpdate", documentId: ID, requests });
    assert.deepEqual(bodyOf(calls[0]), { requests });
  });

  it("throws the Google error without the token", async () => {
    mockFetch([
      {
        status: 404,
        body: {
          error: { code: 404, message: "Requested entity was not found.", status: "NOT_FOUND" },
        },
      },
    ]);
    await assert.rejects(
      run({ operation: "get", documentId: ID }),
      (error: Error) =>
        /get the document \(404 NOT_FOUND\): Requested entity/.test(error.message) &&
        !error.message.includes("ya29"),
    );
  });

  it("needs a credential", async () => {
    await assert.rejects(
      run({ operation: "get", documentId: ID }, null, { type: "other", data: {} }),
      /needs a Google Docs credential/,
    );
  });
});
