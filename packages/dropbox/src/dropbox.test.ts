// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { argHeader, dropboxError } from "./api";
import { dropboxConfig } from "./config";
import { credentialTypes, nodes } from "./index";
import { listPage, metadataOf, normalizePath, requirePath, searchPage } from "./request";

const signal = new AbortController().signal;
type Cred = { type: string; data: Record<string, unknown> };
const oauth: Cred = { type: "dropbox.oauth2", data: { accessToken: "sl.secret" } };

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
      answer.bytes !== undefined
        ? new Uint8Array(answer.bytes)
        : answer.body === undefined && answer.status === 204
          ? null
          : JSON.stringify(answer.body ?? {});
    return new Response(body, { status: answer.status ?? 200, headers: answer.headers });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): Record<string, unknown> =>
  JSON.parse(String(call?.init.body));

const textOf = (call: Call | undefined): string => String(call?.init.body);

const authOf = (call: Call | undefined) =>
  (call?.init.headers as Record<string, string> | undefined)?.authorization;

const headerOf = (call: Call | undefined, name: string) =>
  (call?.init.headers as Record<string, string> | undefined)?.[name] ??
  (call?.init.headers as Record<string, string> | undefined)?.[name.toLowerCase()];

const find = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

const run = async (config: Record<string, unknown>, input: unknown = null, credential = oauth) => {
  const definition = find("dropbox.api");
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
  it("exposes the OAuth2 credential", () => {
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["dropbox.oauth2"],
    );
    const oauth2 = credentialTypes[0]?.oauth2 as
      | { scopes?: string[]; authQuery?: Record<string, string> }
      | undefined;
    assert.deepEqual(oauth2?.scopes, [
      "files.metadata.read",
      "files.content.read",
      "files.content.write",
    ]);
    assert.deepEqual(oauth2?.authQuery, { token_access_type: "offline" });
  });

  it("checks the credential with get_current_account", async () => {
    const calls = mockFetch([{ body: { account_id: "dbid:1" } }]);
    await credentialTypes[0]?.test?.(oauth as never);
    assert.equal(calls[0]?.url, "https://api.dropboxapi.com/2/users/get_current_account");
    assert.equal(textOf(calls[0]), "null");
    assert.equal(authOf(calls[0]), "Bearer sl.secret");
  });

  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      dropboxConfig.safeParse({ resource: "folder", operation: "search" }).success,
      false,
    );
    assert.equal(
      dropboxConfig.safeParse({ resource: "folder", operation: "create" }).success,
      true,
    );
  });
});

describe("api helpers", () => {
  it("makes the Dropbox-API-Arg header HTTP-safe", () => {
    assert.equal(argHeader({ path: "/caf\u00e9.txt" }), '{"path":"/caf\\u00e9.txt"}');
  });

  it("normalizes paths and requires non-root paths", () => {
    assert.equal(normalizePath(""), "");
    assert.equal(normalizePath("/"), "");
    assert.equal(normalizePath("Documents/a.txt"), "/Documents/a.txt");
    assert.equal(normalizePath("id:abc"), "id:abc");
    assert.equal(requirePath("/a", "path", "get"), "/a");
    assert.throws(() => requirePath("", "path", "download"), /"path" is needed to download/);
  });

  it("maps Dropbox errors with hints", () => {
    const error = dropboxError(
      409,
      { error_summary: "path/not_found/...", error: { ".tag": "path_lookup" } },
      "get the metadata",
    );
    assert.match(error.message, /Dropbox could not get the metadata \(409\): path\/not_found/);
    assert.match(error.message, /Check the path/);
  });

  it("retries 429 responses", async () => {
    const calls = mockFetch([
      {
        status: 429,
        body: { error_summary: "too_many_requests", error: { retry_after: 0 } },
        headers: { "retry-after": "0" },
      },
      { body: { id: "id:1", name: "a.txt" } },
    ]);
    const out = await run({ resource: "file", operation: "get", path: "/a.txt" });
    assert.equal(calls.length, 2);
    assert.deepEqual(out, { port: "out", data: { id: "id:1", name: "a.txt" } });
  });
});

describe("file operations", () => {
  it("lists files with pagination", async () => {
    const calls = mockFetch([
      { body: { entries: [{ ".tag": "file", name: "a.txt" }], cursor: "c1", has_more: true } },
      { body: { entries: [{ ".tag": "file", name: "b.txt" }], cursor: "c2", has_more: false } },
    ]);
    const out = await run({
      resource: "file",
      operation: "list",
      path: "/",
      returnAll: true,
      recursive: true,
    });
    assert.deepEqual(out, {
      port: "out",
      data: [
        { ".tag": "file", name: "a.txt" },
        { ".tag": "file", name: "b.txt" },
      ],
    });
    assert.equal(calls[0]?.url, "https://api.dropboxapi.com/2/files/list_folder");
    assert.deepEqual(bodyOf(calls[0]).path, "");
    assert.equal(bodyOf(calls[0]).recursive, true);
    assert.equal(calls[1]?.url, "https://api.dropboxapi.com/2/files/list_folder/continue");
    assert.deepEqual(bodyOf(calls[1]), { cursor: "c1" });
  });

  it("gets file metadata", async () => {
    const calls = mockFetch([{ body: { ".tag": "file", id: "id:1", name: "a.txt" } }]);
    await run({ resource: "file", operation: "get", path: "id:1" });
    assert.equal(calls[0]?.url, "https://api.dropboxapi.com/2/files/get_metadata");
    assert.equal(bodyOf(calls[0]).path, "id:1");
  });

  it("downloads a file as binary data", async () => {
    const calls = mockFetch([
      {
        bytes: new TextEncoder().encode("hello"),
        headers: { "Dropbox-API-Result": JSON.stringify({ name: "a.txt", id: "id:1" }) },
      },
    ]);
    const out = (await run({
      resource: "file",
      operation: "download",
      path: "/a.txt",
      binaryPropertyName: "file",
    })) as { data: { name: string; binary: { file: { data: string; fileName: string } } } };
    assert.equal(calls[0]?.url, "https://content.dropboxapi.com/2/files/download");
    assert.equal(headerOf(calls[0], "Dropbox-API-Arg"), '{"path":"/a.txt"}');
    assert.equal(out.data.name, "a.txt");
    assert.equal(out.data.binary.file.fileName, "a.txt");
    assert.equal(Buffer.from(out.data.binary.file.data, "base64").toString(), "hello");
  });

  it("uploads text content", async () => {
    const calls = mockFetch([{ body: { name: "note.txt", path_lower: "/note.txt" } }]);
    const out = await run({
      resource: "file",
      operation: "upload",
      path: "/note.txt",
      content: "hello",
      mode: "overwrite",
      autorename: true,
      mute: true,
    });
    assert.equal(calls[0]?.url, "https://content.dropboxapi.com/2/files/upload");
    const arg = JSON.parse(headerOf(calls[0], "Dropbox-API-Arg") ?? "{}");
    assert.deepEqual(arg, {
      path: "/note.txt",
      mode: "overwrite",
      autorename: true,
      mute: true,
      strict_conflict: false,
    });
    assert.equal(Buffer.from(calls[0]?.init.body as Uint8Array).toString(), "hello");
    assert.deepEqual(out, { port: "out", data: { name: "note.txt", path_lower: "/note.txt" } });
  });

  it("uploads binary input", async () => {
    const calls = mockFetch([{ body: { name: "a.bin" } }]);
    await run(
      { resource: "file", operation: "upload", path: "/a.bin" },
      { binary: { data: { data: Buffer.from([1, 2, 3]).toString("base64") } } },
    );
    assert.deepEqual([...new Uint8Array(calls[0]?.init.body as Uint8Array)], [1, 2, 3]);
  });

  it("deletes, copies, and moves files with unwrapped metadata", async () => {
    const calls = mockFetch([
      { body: { metadata: { ".tag": "file", name: "a.txt" } } },
      { body: { metadata: { ".tag": "file", name: "b.txt" } } },
      { body: { metadata: { ".tag": "file", name: "c.txt" } } },
    ]);
    const del = await run({ resource: "file", operation: "delete", path: "/a.txt" });
    const copy = await run({
      resource: "file",
      operation: "copy",
      fromPath: "/a.txt",
      toPath: "/b.txt",
      autorename: true,
    });
    const move = await run({
      resource: "file",
      operation: "move",
      fromPath: "/b.txt",
      toPath: "/c.txt",
    });
    assert.deepEqual(del, { port: "out", data: { ".tag": "file", name: "a.txt" } });
    assert.deepEqual(copy, { port: "out", data: { ".tag": "file", name: "b.txt" } });
    assert.deepEqual(move, { port: "out", data: { ".tag": "file", name: "c.txt" } });
    assert.deepEqual(bodyOf(calls[1]), {
      from_path: "/a.txt",
      to_path: "/b.txt",
      autorename: true,
    });
    assert.deepEqual(bodyOf(calls[2]), {
      from_path: "/b.txt",
      to_path: "/c.txt",
      autorename: false,
    });
  });

  it("searches with pagination", async () => {
    const calls = mockFetch([
      {
        body: {
          matches: [{ metadata: { ".tag": "metadata", metadata: { name: "a.txt" } } }],
          cursor: "s1",
          has_more: true,
        },
      },
      {
        body: {
          matches: [{ metadata: { ".tag": "metadata", metadata: { name: "b.txt" } } }],
          has_more: false,
        },
      },
    ]);
    const out = await run({
      resource: "file",
      operation: "search",
      query: "report",
      path: "/docs",
      returnAll: true,
    });
    assert.equal(calls[0]?.url, "https://api.dropboxapi.com/2/files/search_v2");
    assert.equal(bodyOf(calls[0]).query, "report");
    assert.deepEqual((bodyOf(calls[0]).options as Record<string, unknown>).path, "/docs");
    assert.equal(calls[1]?.url, "https://api.dropboxapi.com/2/files/search/continue_v2");
    assert.equal((out as { data: unknown[] }).data.length, 2);
  });
});

describe("folder operations and parsing", () => {
  it("creates, lists, and deletes folders", async () => {
    const calls = mockFetch([
      { body: { metadata: { ".tag": "folder", name: "Docs", path_lower: "/docs" } } },
      { body: { entries: [{ ".tag": "folder", name: "Docs" }], has_more: false } },
      { body: { metadata: { ".tag": "folder", name: "Docs" } } },
    ]);
    const created = await run({
      resource: "folder",
      operation: "create",
      path: "/Docs",
      autorename: true,
    });
    const listed = await run({ resource: "folder", operation: "list", path: "" });
    const deleted = await run({ resource: "folder", operation: "delete", path: "/Docs" });
    assert.deepEqual(created, {
      port: "out",
      data: { ".tag": "folder", name: "Docs", path_lower: "/docs" },
    });
    assert.equal(bodyOf(calls[0]).autorename, true);
    assert.equal((listed as { data: unknown[] }).data.length, 1);
    assert.deepEqual(deleted, { port: "out", data: { ".tag": "folder", name: "Docs" } });
  });

  it("parses pages and metadata wrappers", () => {
    assert.deepEqual(listPage({ entries: [{ id: "1" }, 2], cursor: "c", has_more: true }), {
      entries: [{ id: "1" }],
      cursor: "c",
      hasMore: true,
    });
    assert.deepEqual(searchPage({ matches: [{ x: 1 }], has_more: false }), {
      entries: [{ x: 1 }],
      cursor: undefined,
      hasMore: false,
    });
    assert.deepEqual(metadataOf({ metadata: { id: "1" } }), { id: "1" });
  });
});

describe("errors", () => {
  it("needs a connected credential", async () => {
    await assert.rejects(
      run({ operation: "list" }, null, null as never),
      /needs a Dropbox credential/,
    );
    await assert.rejects(
      run({ operation: "list" }, null, { type: "dropbox.oauth2", data: {} } as never),
      /not connected to an account/,
    );
  });

  it("surfaces Dropbox errors without leaking the token", async () => {
    mockFetch([{ status: 409, body: { error_summary: "path/not_found/." } }]);
    await assert.rejects(
      run({ resource: "file", operation: "get", path: "/missing.txt" }),
      (error: Error) => {
        assert.match(error.message, /path\/not_found/);
        assert.doesNotMatch(error.message, /sl\.secret/);
        return true;
      },
    );
  });
});
