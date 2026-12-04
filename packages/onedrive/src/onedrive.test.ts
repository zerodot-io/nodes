// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callGraph, graphError, ONEDRIVE_OAUTH2_CREDENTIAL } from "./api";
import { onedriveConfig } from "./config";
import { onedriveOAuth2 } from "./credential";
import { credentialTypes, nodes } from "./index";
import { itemPath, itemsOf, quoteOData, SIMPLE_UPLOAD_MAX_BYTES, uploadRequest } from "./request";

const signal = new AbortController().signal;
type Cred = { type: string; data: Record<string, unknown> };
const oauth: Cred = { type: ONEDRIVE_OAUTH2_CREDENTIAL, data: { accessToken: "tok.secret" } };

type Call = { url: string; init: RequestInit };
type Answer = {
  body?: unknown;
  status?: number;
  bytes?: Uint8Array;
  headers?: Record<string, string>;
};

function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? {};
    const body =
      answer.status === 204
        ? null
        : answer.bytes
          ? new Uint8Array(answer.bytes)
          : JSON.stringify(answer.body ?? {});
    return new Response(body, { status: answer.status ?? 200, headers: answer.headers });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): Record<string, unknown> =>
  JSON.parse(String(call?.init.body));

const authOf = (call: Call | undefined) =>
  (call?.init.headers as Record<string, string> | undefined)?.authorization;

const searchOf = (call: Call | undefined) => new URL(call?.url ?? "").searchParams;

const find = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

const run = async (config: Record<string, unknown>, input: unknown = null, credential = oauth) => {
  const definition = find("onedrive.api");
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

afterEach(() => mock.restoreAll());

describe("credential and config", () => {
  it("signs in with the tenant of the credential, or common", () => {
    assert.match(
      onedriveOAuth2({ tenant: "contoso.onmicrosoft.com" }).authUrl,
      /login\.microsoftonline\.com\/contoso\.onmicrosoft\.com\/oauth2\/v2\.0\/authorize$/,
    );
    assert.match(
      onedriveOAuth2({}).tokenUrl,
      /login\.microsoftonline\.com\/common\/oauth2\/v2\.0\/token$/,
    );
  });

  it("exposes the OneDrive OAuth2 credential", () => {
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["onedrive.oauth2"],
    );
    assert.equal(credentialTypes[0]?.label, "OneDrive OAuth2");
  });

  it("rejects operations that do not belong to the resource", () => {
    assert.equal(
      onedriveConfig.safeParse({ resource: "folder", operation: "search" }).success,
      false,
    );
    assert.equal(
      onedriveConfig.safeParse({ resource: "folder", operation: "create" }).success,
      true,
    );
  });

  it("requires itemId or path for file get", () => {
    const result = onedriveConfig.safeParse({ resource: "file", operation: "get" });
    assert.equal(result.success, false);
  });
});

describe("request helpers", () => {
  it("builds item paths for id, root path, and root", () => {
    assert.equal(itemPath("abc 123", undefined), "/me/drive/items/abc%20123");
    assert.equal(
      itemPath(undefined, "/Documents/My File.txt"),
      "/me/drive/root:/Documents/My%20File.txt:",
    );
  });

  it("quotes OData search text", () => {
    assert.equal(quoteOData("it's"), "'it''s'");
  });

  it("reads Graph collection pages", () => {
    assert.deepEqual(itemsOf({ value: [{ id: "1" }, 2], "@odata.nextLink": "next" }), {
      items: [{ id: "1" }],
      next: "next",
    });
  });
});

describe("upload size", () => {
  it("refuses a file over the simple upload limit before any call", () => {
    const big = { byteLength: SIMPLE_UPLOAD_MAX_BYTES + 1 } as unknown as Uint8Array;
    assert.throws(() => uploadRequest("root", "big.bin", big), /at most 250 MB/);
    const ok = { byteLength: SIMPLE_UPLOAD_MAX_BYTES } as unknown as Uint8Array;
    assert.doesNotThrow(() => uploadRequest("root", "ok.bin", ok));
  });
});

describe("api", () => {
  it("does not send the token to a nextLink on another host", async () => {
    const calls = mockFetch([
      {
        body: {
          value: [{ id: "a" }],
          "@odata.nextLink": "https://evil.example.com/steal?$skiptoken=abc",
        },
      },
    ]);
    await assert.rejects(
      run({ resource: "file", operation: "list", parentId: "root", returnAll: true }),
      /not a Microsoft Graph address/,
    );
    assert.equal(calls.length, 1);
  });

  it("formats Graph errors", () => {
    const error = graphError(
      404,
      { error: { code: "itemNotFound", message: "Missing" } },
      "get the file",
    );
    assert.match(
      error.message,
      /Microsoft Graph could not get the file \(404 itemNotFound\): Missing/,
    );
  });

  it("retries 429 with Retry-After", async () => {
    const calls = mockFetch([
      {
        status: 429,
        body: { error: { code: "activityLimitReached", message: "slow" } },
        headers: { "retry-after": "0" },
      },
      { body: { id: "1" } },
    ]);
    const out = await callGraph(
      "tok",
      { method: "GET", path: "/me/drive", action: "check the credential" },
      { signal, timeoutMs: 30_000 },
    );
    assert.deepEqual(out, { id: "1" });
    assert.equal(calls.length, 2);
  });
});

describe("file operations", () => {
  it("lists children with pagination", async () => {
    const calls = mockFetch([
      {
        body: {
          value: [{ id: "a" }],
          "@odata.nextLink":
            "https://graph.microsoft.com/v1.0/me/drive/root/children?$skiptoken=abc",
        },
      },
      { body: { value: [{ id: "b" }] } },
    ]);
    const out = (await run({
      resource: "file",
      operation: "list",
      parentId: "root",
      returnAll: true,
    })) as {
      data: unknown[];
    };
    assert.deepEqual(out.data, [{ id: "a" }, { id: "b" }]);
    assert.equal(calls.length, 2);
    assert.match(calls[0]?.url ?? "", /\/me\/drive\/root\/children\?/);
    assert.equal(
      searchOf(calls[0]).get("$select"),
      "id,name,size,file,folder,parentReference,webUrl,createdDateTime,lastModifiedDateTime,@microsoft.graph.downloadUrl",
    );
    assert.equal(
      calls[1]?.url,
      "https://graph.microsoft.com/v1.0/me/drive/root/children?$skiptoken=abc",
    );
    assert.equal(authOf(calls[0]), "Bearer tok.secret");
  });

  it("gets a file by path", async () => {
    const calls = mockFetch([{ body: { id: "1", name: "report.pdf" } }]);
    const out = await run({ resource: "file", operation: "get", path: "/Docs/report.pdf" });
    assert.deepEqual(out, { port: "out", data: { id: "1", name: "report.pdf" } });
    assert.match(calls[0]?.url ?? "", /\/me\/drive\/root:\/Docs\/report\.pdf:/);
  });

  it("downloads file content as binary", async () => {
    const calls = mockFetch([
      { body: { id: "1", name: "a.txt", file: { mimeType: "text/plain" } } },
      { status: 302, headers: { location: "https://download.example/file" } },
      { bytes: new TextEncoder().encode("hello"), headers: { "content-type": "text/plain" } },
    ]);
    const out = (await run({ resource: "file", operation: "download", itemId: "1" })) as {
      data: { binary: { data: { data: string; fileName: string } } };
    };
    assert.equal(out.data.binary.data.fileName, "a.txt");
    assert.equal(Buffer.from(out.data.binary.data.data, "base64").toString("utf8"), "hello");
    assert.match(calls[1]?.url ?? "", /\/me\/drive\/items\/1\/content$/);
    assert.equal(calls[2]?.url, "https://download.example/file");
  });

  it("uploads binary content", async () => {
    const calls = mockFetch([{ body: { id: "new", name: "hello.txt" } }]);
    const out = await run(
      { resource: "file", operation: "upload", parentId: "root", name: "hello.txt" },
      {
        binary: {
          data: {
            data: Buffer.from("hello").toString("base64"),
            fileName: "hello.txt",
            mimeType: "text/plain",
          },
        },
      },
    );
    assert.deepEqual(out, { port: "out", data: { id: "new", name: "hello.txt" } });
    assert.equal(calls[0]?.init.method, "PUT");
    assert.match(calls[0]?.url ?? "", /\/me\/drive\/root:\/hello\.txt:\/content\?/);
  });

  it("uploads text content when no binary is present", async () => {
    const calls = mockFetch([{ body: { id: "new", name: "note.txt" } }]);
    await run(
      { resource: "file", operation: "upload", parentId: "root", name: "note.txt", content: "hi" },
      {},
    );
    assert.equal(Buffer.from(calls[0]?.init.body as Uint8Array).toString("utf8"), "hi");
  });

  it("deletes a file", async () => {
    const calls = mockFetch([{ status: 204 }]);
    const out = await run({ resource: "file", operation: "delete", itemId: "1" });
    assert.deepEqual(out, { port: "out", data: { success: true, id: "1", deleted: true } });
    assert.equal(calls[0]?.init.method, "DELETE");
  });

  it("copies a file and returns monitor URL", async () => {
    const calls = mockFetch([
      {
        status: 202,
        body: null,
        headers: { location: "https://graph.microsoft.com/v1.0/monitor/123" },
      },
    ]);
    const out = await run({
      resource: "file",
      operation: "copy",
      itemId: "1",
      destinationParentId: "dest",
      name: "copy.txt",
    });
    assert.deepEqual(out, {
      port: "out",
      data: {
        success: true,
        id: "1",
        status: 202,
        monitorUrl: "https://graph.microsoft.com/v1.0/monitor/123",
        async: true,
      },
    });
    assert.deepEqual(bodyOf(calls[0]), { parentReference: { id: "dest" }, name: "copy.txt" });
  });

  it("moves a file", async () => {
    const calls = mockFetch([{ body: { id: "1", parentReference: { id: "dest" } } }]);
    await run({ resource: "file", operation: "move", itemId: "1", destinationParentId: "dest" });
    assert.equal(calls[0]?.init.method, "PATCH");
    assert.deepEqual(bodyOf(calls[0]), { parentReference: { id: "dest" } });
  });

  it("searches files", async () => {
    const calls = mockFetch([{ body: { value: [{ id: "1", name: "report.pdf" }] } }]);
    const out = (await run({ resource: "file", operation: "search", query: "report" })) as {
      data: unknown[];
    };
    assert.equal(out.data.length, 1);
    assert.match(calls[0]?.url ?? "", /\/me\/drive\/root\/search\(q='report'\)/);
  });
});

describe("folder operations", () => {
  it("creates a folder with conflict behavior", async () => {
    const calls = mockFetch([{ body: { id: "f1", name: "New", folder: {} } }]);
    const out = await run({
      resource: "folder",
      operation: "create",
      parentId: "root",
      name: "New",
      conflictBehavior: "fail",
    });
    assert.deepEqual(out, { port: "out", data: { id: "f1", name: "New", folder: {} } });
    assert.deepEqual(bodyOf(calls[0]), {
      name: "New",
      folder: {},
      "@microsoft.graph.conflictBehavior": "fail",
    });
  });

  it("lists folder children", async () => {
    mockFetch([{ body: { value: [{ id: "f1", folder: {} }] } }]);
    const out = (await run({ resource: "folder", operation: "list", parentId: "root" })) as {
      data: unknown[];
    };
    assert.deepEqual(out.data, [{ id: "f1", folder: {} }]);
  });

  it("deletes a folder", async () => {
    const calls = mockFetch([{ status: 204 }]);
    const out = await run({ resource: "folder", operation: "delete", itemId: "f1" });
    assert.deepEqual(out, { port: "out", data: { success: true, id: "f1", deleted: true } });
    assert.match(calls[0]?.url ?? "", /\/me\/drive\/items\/f1$/);
  });
});
