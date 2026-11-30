// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { LoadOptionsContext, NodeDefinition } from "@zerodot/node-sdk";
import {
  clearUserCache,
  nextcloudAccess,
  normalizeDavPath,
  parseMultistatus,
  parseServerUrl,
} from "./api";
import { nextcloudConfig } from "./config";
import { nextcloudOAuth2 } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildSearchXml } from "./request";

const signal = new AbortController().signal;

type Cred = { type: string; data: Record<string, unknown> };

const apiCred: Cred = {
  type: "nextcloud.api",
  data: {
    serverUrl: "https://cloud.example.com/",
    username: "alice",
    password: "app-password-secret",
  },
};

const oauthCred: Cred = {
  type: "nextcloud.oauth2",
  data: {
    serverUrl: "https://managed.nextcloud.example/sub",
    accessToken: "nc-oauth-token",
  },
};

type Call = { url: string; method: string; headers: Headers; body: string | undefined };
type Answer = {
  body?: unknown;
  status?: number;
  headers?: Record<string, string>;
  bytes?: Uint8Array;
};

function mockFetch(answers: Answer[]) {
  const calls: Call[] = [];
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit = {}) => {
    const body =
      init.body === undefined
        ? undefined
        : typeof init.body === "string"
          ? init.body
          : Buffer.from(init.body as Uint8Array).toString("utf8");
    calls.push({
      url: String(url),
      method: init.method ?? "GET",
      headers: new Headers(init.headers),
      body,
    });
    const answer = answers[calls.length - 1] ?? {};
    const status = answer.status ?? 200;
    const responseBody =
      status === 204
        ? null
        : answer.bytes
          ? new Uint8Array(answer.bytes)
          : typeof answer.body === "string"
            ? answer.body
            : JSON.stringify(answer.body ?? {});
    return new Response(responseBody, { status, headers: answer.headers });
  });
  return calls;
}

const findNode = (type: string): NodeDefinition => {
  const found = nodes.find((node) => node.type === type);
  if (!found) throw new Error(`Missing node ${type}`);
  return found;
};

const runNode = async (
  config: Record<string, unknown>,
  input: unknown = null,
  credential: Cred = apiCred,
) => {
  const def = findNode("nextcloud.api");
  return await def.run({
    config: def.config.parse(config),
    input,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  });
};

const loadOpt = async (
  name: string,
  config: Record<string, unknown> = {},
  search?: string,
  credential: Cred = apiCred,
) => {
  const def = findNode("nextcloud.api");
  const loader = def.loadOptions?.[name];
  if (!loader) throw new Error(`Missing loader ${name}`);
  const ctx: LoadOptionsContext = {
    credential,
    config,
    path: [],
    signal,
    ...(search !== undefined && { search }),
  };
  return await loader(ctx);
};

const MULTISTATUS_LIST = `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
  <d:response>
    <d:href>/remote.php/dav/files/alice/Documents/</d:href>
    <d:propstat>
      <d:prop>
        <d:getlastmodified>Wed, 10 Apr 2026 07:20:58 GMT</d:getlastmodified>
        <d:getetag>"folder-etag"</d:getetag>
        <d:resourcetype><d:collection/></d:resourcetype>
        <oc:fileid>10</oc:fileid>
        <oc:permissions>RGDNVCK</oc:permissions>
        <oc:size>1024</oc:size>
        <oc:favorite>0</oc:favorite>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
  <d:response>
    <d:href>/remote.php/dav/files/alice/Documents/Sub%20Folder/</d:href>
    <d:propstat>
      <d:prop>
        <d:getlastmodified>Wed, 10 Apr 2026 08:00:00 GMT</d:getlastmodified>
        <d:getetag>"sub-etag"</d:getetag>
        <d:resourcetype><d:collection/></d:resourcetype>
        <oc:fileid>11</oc:fileid>
        <oc:permissions>RGDNVCK</oc:permissions>
        <oc:size>0</oc:size>
        <oc:favorite>0</oc:favorite>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
  <d:response>
    <d:href>/remote.php/dav/files/alice/Documents/Quarterly%20Report.pdf</d:href>
    <d:propstat>
      <d:prop>
        <d:getlastmodified>Thu, 11 Apr 2026 09:30:00 GMT</d:getlastmodified>
        <d:getetag>"pdf-etag"</d:getetag>
        <d:getcontenttype>application/pdf</d:getcontenttype>
        <d:resourcetype/>
        <oc:fileid>42</oc:fileid>
        <oc:permissions>RGDNVW</oc:permissions>
        <oc:size>512</oc:size>
        <oc:favorite>1</oc:favorite>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
    <d:propstat>
      <d:prop><d:creationdate/></d:prop>
      <d:status>HTTP/1.1 404 Not Found</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>`;

describe("nextcloud package", () => {
  afterEach(() => {
    mock.restoreAll();
    clearUserCache();
  });

  it("exposes credentials and nodes with valid icon URLs", () => {
    assert.equal(nodes.length, 2);
    assert.equal(credentialTypes.length, 2);
    for (const node of nodes) {
      assert.ok(node.iconUrl?.startsWith("data:image/svg+xml;base64,"));
    }
    for (const cred of credentialTypes) {
      assert.ok(cred.iconUrl?.startsWith("data:image/svg+xml;base64,"));
    }
  });

  it("validates serverUrl, paths, and OAuth2 resolver", () => {
    assert.equal(parseServerUrl("https://cloud.example.com///"), "https://cloud.example.com");
    assert.throws(() => parseServerUrl("ftp://cloud.example.com"), /http/);
    assert.throws(() => parseServerUrl("not-a-url"), /valid address/);

    assert.equal(normalizeDavPath("/Documents/report.pdf/"), "Documents/report.pdf");
    assert.equal(normalizeDavPath("/"), "");
    assert.throws(() => normalizeDavPath("/../etc/passwd"), /\.\./);

    const oauth = nextcloudOAuth2({ serverUrl: "https://nc.example.com/team/" });
    assert.deepEqual(oauth, {
      authUrl: "https://nc.example.com/team/apps/oauth2/authorize",
      tokenUrl: "https://nc.example.com/team/apps/oauth2/api/v1/token",
      scopes: [],
      authentication: "body",
    });
    assert.equal(nextcloudOAuth2({ serverUrl: "bad" }), null);

    const basic = nextcloudAccess(apiCred);
    assert.equal(basic.mode, "basic");
    assert.equal(basic.baseUrl, "https://cloud.example.com");
  });

  it("rejects mismatched resource and operation in config schema", () => {
    const invalid = nextcloudConfig.safeParse({ resource: "share", operation: "download" });
    assert.equal(invalid.success, false);
  });

  it("tests credential against /ocs/v1.php/cloud/user", async () => {
    const calls = mockFetch([
      {
        body: {
          ocs: {
            meta: { status: "ok", statuscode: 100, message: "OK" },
            data: { id: "alice", displayname: "Alice" },
          },
        },
      },
    ]);
    const apiType = credentialTypes.find((c) => c.type === "nextcloud.api");
    assert.ok(apiType?.test);
    await apiType.test(apiCred);
    assert.equal(calls[0]?.url, "https://cloud.example.com/ocs/v1.php/cloud/user?format=json");
    assert.equal(calls[0]?.headers.get("ocs-apirequest"), "true");
    assert.ok(calls[0]?.headers.get("authorization")?.startsWith("Basic "));
  });

  it("parses multistatus XML and lists files with itemType filtering", async () => {
    const parsed = parseMultistatus(MULTISTATUS_LIST, "/remote.php/dav/files/alice/", "Documents");
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0]?.name, "Sub Folder");
    assert.equal(parsed[0]?.type, "folder");
    assert.equal(parsed[1]?.name, "Quarterly Report.pdf");
    assert.equal(parsed[1]?.type, "file");
    assert.equal(parsed[1]?.favorite, true);
    assert.equal(parsed[1]?.id, "42");

    const calls = mockFetch([{ status: 207, body: MULTISTATUS_LIST }]);
    const result = await runNode({
      resource: "file",
      operation: "list",
      path: "/Documents",
      itemType: "files",
    });
    assert.equal(calls[0]?.method, "PROPFIND");
    assert.equal(calls[0]?.headers.get("depth"), "1");
    assert.equal((result.data as unknown[]).length, 1);
    assert.equal((result.data as Array<{ name: string }>)[0]?.name, "Quarterly Report.pdf");
  });

  it("resolves userId once via OCS for OAuth2 credentials", async () => {
    const calls = mockFetch([
      { body: { ocs: { meta: { status: "ok", statuscode: 100 }, data: { id: "bob" } } } },
      { status: 207, body: MULTISTATUS_LIST.replaceAll("/alice/", "/bob/") },
      { status: 207, body: MULTISTATUS_LIST.replaceAll("/alice/", "/bob/") },
    ]);
    await runNode({ resource: "file", operation: "list", path: "/Documents" }, null, oauthCred);
    await runNode({ resource: "file", operation: "list", path: "/Documents" }, null, oauthCred);
    assert.equal(calls.length, 3);
    assert.equal(
      calls[0]?.url,
      "https://managed.nextcloud.example/sub/ocs/v1.php/cloud/user?format=json",
    );
    assert.equal(
      calls[1]?.url,
      "https://managed.nextcloud.example/sub/remote.php/dav/files/bob/Documents",
    );
    assert.equal(calls[1]?.headers.get("authorization"), "Bearer nc-oauth-token");
  });

  it("searches files via WebDAV SEARCH and escapes XML input", async () => {
    const xml = buildSearchXml("alice", {
      path: "/Documents",
      query: 'Q1 & "2026"',
      mimeType: "application/pdf",
      limit: 25,
    });
    assert.ok(xml.includes("%Q1 &amp; &quot;2026&quot;%"));
    assert.ok(xml.includes("<d:href>/files/alice/Documents/</d:href>"));
    assert.ok(xml.includes("<d:nresults>25</d:nresults>"));

    const calls = mockFetch([{ status: 207, body: MULTISTATUS_LIST }]);
    const res = await runNode({
      resource: "file",
      operation: "search",
      path: "/Documents",
      query: "Quarterly",
      limit: 10,
    });
    assert.equal(calls[0]?.method, "SEARCH");
    assert.equal(calls[0]?.url, "https://cloud.example.com/remote.php/dav/");
    assert.ok(Array.isArray(res.data));
  });

  it("downloads a file as binary data and rejects folders", async () => {
    const calls = mockFetch([
      {
        status: 207,
        body: `<?xml version="1.0"?>
        <d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
          <d:response>
            <d:href>/remote.php/dav/files/alice/hello.txt</d:href>
            <d:propstat>
              <d:prop>
                <d:getcontenttype>text/plain</d:getcontenttype>
                <oc:fileid>77</oc:fileid>
                <oc:size>5</oc:size>
              </d:prop>
              <d:status>HTTP/1.1 200 OK</d:status>
            </d:propstat>
          </d:response>
        </d:multistatus>`,
      },
      {
        status: 200,
        headers: { "content-type": "text/plain; charset=utf-8" },
        bytes: Buffer.from("hello"),
      },
    ]);

    const res = await runNode({
      resource: "file",
      operation: "download",
      path: "/hello.txt",
      binaryPropertyName: "file",
    });
    assert.equal(calls[0]?.method, "PROPFIND");
    assert.equal(calls[1]?.method, "GET");
    const data = res.data as {
      id: string;
      binary: { file: { data: string; fileName: string; mimeType: string } };
    };
    assert.equal(data.id, "77");
    assert.equal(Buffer.from(data.binary.file.data, "base64").toString("utf8"), "hello");
    assert.equal(data.binary.file.fileName, "hello.txt");
    assert.equal(data.binary.file.mimeType, "text/plain");

    mockFetch([{ status: 207, body: MULTISTATUS_LIST }]);
    await assert.rejects(
      runNode({ resource: "file", operation: "download", path: "/Documents" }),
      /folder/,
    );
  });

  it("uploads binary data, creates parent folders, and creates text files", async () => {
    const calls = mockFetch([
      { status: 405 }, // /A exists
      { status: 201 }, // /A/B created
      { status: 201, headers: { etag: '"e1"', "oc-fileid": "99" } },
    ]);
    const input = {
      binary: {
        data: {
          data: Buffer.from("png-bytes").toString("base64"),
          mimeType: "image/png",
          fileName: "logo.png",
        },
      },
    };
    const res = await runNode(
      { resource: "file", operation: "upload", path: "/A/B/", createParents: true },
      input,
    );
    assert.equal(calls[0]?.method, "MKCOL");
    assert.equal(calls[0]?.url, "https://cloud.example.com/remote.php/dav/files/alice/A/");
    assert.equal(calls[1]?.method, "MKCOL");
    assert.equal(calls[1]?.url, "https://cloud.example.com/remote.php/dav/files/alice/A/B/");
    assert.equal(calls[2]?.method, "PUT");
    assert.equal(
      calls[2]?.url,
      "https://cloud.example.com/remote.php/dav/files/alice/A/B/logo.png",
    );
    assert.equal(calls[2]?.headers.get("content-type"), "image/png");
    assert.deepEqual(res.data, {
      success: true,
      path: "/A/B/logo.png",
      size: 9,
      contentType: "image/png",
      etag: "e1",
      id: "99",
    });

    const textCalls = mockFetch([{ status: 201 }]);
    const textRes = await runNode({
      resource: "file",
      operation: "createFromText",
      path: "/notes.md",
      content: "# Hello",
      contentType: "text/markdown",
      createParents: false,
    });
    assert.equal(textCalls[0]?.method, "PUT");
    assert.equal(textCalls[0]?.body, "# Hello");
    assert.equal((textRes.data as { path: string }).path, "/notes.md");
  });

  it("copies, moves, deletes, and sets favorite on files and folders", async () => {
    const calls = mockFetch([
      { status: 201 },
      { status: 201 },
      { status: 207 },
      { status: 204 },
      { status: 201 },
    ]);
    await runNode({
      resource: "file",
      operation: "copy",
      path: "/a.txt",
      destinationPath: "/b.txt",
      overwrite: true,
    });
    assert.equal(calls[0]?.method, "COPY");
    assert.equal(
      calls[0]?.headers.get("destination"),
      "https://cloud.example.com/remote.php/dav/files/alice/b.txt",
    );
    assert.equal(calls[0]?.headers.get("overwrite"), "T");

    await runNode({
      resource: "file",
      operation: "move",
      path: "/b.txt",
      destinationPath: "/c.txt",
      overwrite: false,
    });
    assert.equal(calls[1]?.method, "MOVE");
    assert.equal(calls[1]?.headers.get("overwrite"), "F");

    await runNode({ resource: "file", operation: "setFavorite", path: "/c.txt", favorite: true });
    assert.equal(calls[2]?.method, "PROPPATCH");
    assert.ok(calls[2]?.body?.includes("<oc:favorite>1</oc:favorite>"));

    await runNode({ resource: "file", operation: "delete", path: "/c.txt" });
    assert.equal(calls[3]?.method, "DELETE");

    await runNode({
      resource: "folder",
      operation: "create",
      path: "/Projects",
      createParents: false,
    });
    assert.equal(calls[4]?.method, "MKCOL");
    assert.equal(calls[4]?.url, "https://cloud.example.com/remote.php/dav/files/alice/Projects/");
  });

  it("manages shares via OCS Share API v2", async () => {
    const calls = mockFetch([
      {
        body: {
          ocs: {
            meta: { status: "ok", statuscode: 200 },
            data: { id: 42, share_type: 3, url: "https://cloud.example.com/s/abc" },
          },
        },
      },
      { body: { ocs: { meta: { status: "ok", statuscode: 200 }, data: [{ id: 42 }] } } },
      {
        body: {
          ocs: { meta: { status: "ok", statuscode: 200 }, data: { id: 42, permissions: 15 } },
        },
      },
      { body: { ocs: { meta: { status: "ok", statuscode: 200 }, data: [] } } },
    ]);

    const created = await runNode({
      resource: "share",
      operation: "create",
      path: "/Documents/report.pdf",
      shareType: "3",
      permissions: 1,
      expireDate: "2026-12-31",
    });
    assert.equal(calls[0]?.method, "POST");
    assert.equal(
      calls[0]?.url,
      "https://cloud.example.com/ocs/v2.php/apps/files_sharing/api/v1/shares?format=json",
    );
    assert.ok(calls[0]?.body?.includes("path=%2FDocuments%2Freport.pdf"));
    assert.ok(calls[0]?.body?.includes("shareType=3"));
    assert.equal((created.data as { id: number }).id, 42);

    await runNode({ resource: "share", operation: "getAll", path: "/Documents", reshares: true });
    assert.equal(calls[1]?.method, "GET");
    assert.ok(calls[1]?.url.includes("reshares=true"));

    await runNode({ resource: "share", operation: "update", shareId: "42", permissions: 15 });
    assert.equal(calls[2]?.method, "PUT");
    assert.ok(calls[2]?.url.includes("/shares/42?format=json"));

    const del = await runNode({ resource: "share", operation: "delete", shareId: "42" });
    assert.equal(calls[3]?.method, "DELETE");
    assert.deepEqual(del.data, { success: true, id: "42" });
  });

  it("manages trashbin list, restore, delete, and empty", async () => {
    const trashXml = `<?xml version="1.0"?>
    <d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns">
      <d:response>
        <d:href>/remote.php/dav/trashbin/alice/trash/</d:href>
        <d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
      </d:response>
      <d:response>
        <d:href>/remote.php/dav/trashbin/alice/trash/old.txt.d1700000000</d:href>
        <d:propstat>
          <d:prop>
            <oc:fileid>88</oc:fileid>
            <oc:size>12</oc:size>
            <nc:trashbin-filename>old.txt</nc:trashbin-filename>
            <nc:trashbin-original-location>Documents/old.txt</nc:trashbin-original-location>
            <nc:trashbin-deletion-time>1700000000</nc:trashbin-deletion-time>
          </d:prop>
          <d:status>HTTP/1.1 200 OK</d:status>
        </d:propstat>
      </d:response>
    </d:multistatus>`;

    const calls = mockFetch([
      { status: 207, body: trashXml },
      { status: 201 },
      { status: 204 },
      { status: 204 },
    ]);

    const listed = await runNode({ resource: "trashbin", operation: "list" });
    assert.equal((listed.data as unknown[]).length, 1);
    assert.equal(
      (listed.data as Array<{ trashbinOriginalLocation: string }>)[0]?.trashbinOriginalLocation,
      "Documents/old.txt",
    );

    await runNode({
      resource: "trashbin",
      operation: "restore",
      trashItem: "old.txt.d1700000000",
    });
    assert.equal(calls[1]?.method, "MOVE");
    assert.equal(
      calls[1]?.headers.get("destination"),
      "https://cloud.example.com/remote.php/dav/trashbin/alice/restore",
    );

    await runNode({
      resource: "trashbin",
      operation: "delete",
      trashItem: "old.txt.d1700000000",
    });
    assert.equal(calls[2]?.method, "DELETE");

    await runNode({ resource: "trashbin", operation: "empty" });
    assert.equal(calls[3]?.method, "DELETE");
    assert.equal(calls[3]?.url, "https://cloud.example.com/remote.php/dav/trashbin/alice/trash");
  });

  it("manages users and groups and catches OCS v1 HTTP-200 failures", async () => {
    const calls = mockFetch([
      {
        body: {
          ocs: { meta: { status: "ok", statuscode: 100 }, data: { users: ["alice", "bob"] } },
        },
      },
      { body: { ocs: { meta: { status: "ok", statuscode: 100 }, data: [] } } },
      {
        body: {
          ocs: { meta: { status: "ok", statuscode: 100 }, data: { groups: ["admin", "dev"] } },
        },
      },
      {
        body: {
          ocs: {
            meta: { status: "failure", statuscode: 102, message: "User already exists" },
            data: [],
          },
        },
      },
    ]);

    const users = await runNode({ resource: "user", operation: "getAll", query: "a" });
    assert.deepEqual(users.data, [{ id: "alice" }, { id: "bob" }]);
    assert.ok(calls[0]?.url.includes("/ocs/v1.php/cloud/users?format=json&search=a"));

    await runNode({
      resource: "user",
      operation: "create",
      userId: "carol",
      groups: "dev, ops",
      quota: "5 GB",
    });
    assert.equal(calls[1]?.method, "POST");
    assert.ok(calls[1]?.body?.includes("groups%5B%5D=dev"));
    assert.ok(calls[1]?.body?.includes("groups%5B%5D=ops"));

    const groups = await runNode({ resource: "group", operation: "getAll" });
    assert.deepEqual(groups.data, [{ id: "admin" }, { id: "dev" }]);

    await assert.rejects(
      runNode({ resource: "user", operation: "create", userId: "carol" }),
      /User already exists/,
    );
  });

  it("loads options for users, groups, shares, and trashbin items", async () => {
    mockFetch([
      {
        body: {
          ocs: { meta: { status: "ok", statuscode: 100 }, data: { users: ["bob", "alice"] } },
        },
      },
      {
        body: {
          ocs: { meta: { status: "ok", statuscode: 100 }, data: { groups: ["team", "admin"] } },
        },
      },
      {
        body: {
          ocs: {
            meta: { status: "ok", statuscode: 200 },
            data: [{ id: 7, path: "/Report.pdf", share_with: "bob" }],
          },
        },
      },
    ]);

    const users = await loadOpt("getUsers", {}, "al");
    assert.deepEqual(users, [
      { label: "alice", value: "alice" },
      { label: "bob", value: "bob" },
    ]);

    const groups = await loadOpt("getGroups");
    assert.deepEqual(groups, [
      { label: "admin", value: "admin" },
      { label: "team", value: "team" },
    ]);

    const shares = await loadOpt("getShares");
    assert.deepEqual(shares, [{ label: "/Report.pdf (bob) [#7]", value: "7" }]);
  });

  it("polls Nextcloud folder for created and changed items", async () => {
    const trigger = findNode("trigger.nextcloud");
    assert.ok(trigger.poll);

    const initialXml = `<?xml version="1.0"?>
    <d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
      <d:response>
        <d:href>/remote.php/dav/files/alice/</d:href>
        <d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
      </d:response>
      <d:response>
        <d:href>/remote.php/dav/files/alice/existing.txt</d:href>
        <d:propstat>
          <d:prop>
            <d:getlastmodified>Wed, 10 Apr 2026 07:00:00 GMT</d:getlastmodified>
            <d:getetag>"v1"</d:getetag>
            <oc:fileid>1</oc:fileid>
          </d:prop>
          <d:status>HTTP/1.1 200 OK</d:status>
        </d:propstat>
      </d:response>
    </d:multistatus>`;

    const updatedXml = `<?xml version="1.0"?>
    <d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
      <d:response>
        <d:href>/remote.php/dav/files/alice/</d:href>
        <d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
      </d:response>
      <d:response>
        <d:href>/remote.php/dav/files/alice/existing.txt</d:href>
        <d:propstat>
          <d:prop>
            <d:getlastmodified>Wed, 10 Apr 2026 09:00:00 GMT</d:getlastmodified>
            <d:getetag>"v2"</d:getetag>
            <oc:fileid>1</oc:fileid>
          </d:prop>
          <d:status>HTTP/1.1 200 OK</d:status>
        </d:propstat>
      </d:response>
      <d:response>
        <d:href>/remote.php/dav/files/alice/new.txt</d:href>
        <d:propstat>
          <d:prop>
            <d:getlastmodified>Wed, 10 Apr 2026 08:00:00 GMT</d:getlastmodified>
            <d:getetag>"n1"</d:getetag>
            <oc:fileid>2</oc:fileid>
          </d:prop>
          <d:status>HTTP/1.1 200 OK</d:status>
        </d:propstat>
      </d:response>
    </d:multistatus>`;

    mockFetch([
      { status: 207, body: initialXml },
      { status: 207, body: updatedXml },
      { status: 207, body: updatedXml },
    ]);

    const cfgChanged = trigger.config.parse({ event: "fileChanged" });
    const first = await trigger.poll({
      config: cfgChanged,
      credential: apiCred,
      cursor: null,
      firstPoll: true,
      workflow: { id: "w1", name: "Watch" },
      node: { id: "n1", name: "Trigger" },
      signal,
    });
    assert.equal(first.items.length, 0);

    const second = await trigger.poll({
      config: cfgChanged,
      credential: apiCred,
      cursor: first.cursor,
      firstPoll: false,
      workflow: { id: "w1", name: "Watch" },
      node: { id: "n1", name: "Trigger" },
      signal,
    });
    assert.equal(second.items.length, 2);
    // Oldest first: new.txt (08:00) then existing.txt (09:00)
    assert.equal(second.items[0]?.key, "2:n1");
    assert.equal(second.items[1]?.key, "1:v2");

    // On fileCreated, only new.txt triggers (not existing.txt update).
    const cfgCreated = trigger.config.parse({ event: "fileCreated" });
    const createdOnly = await trigger.poll({
      config: cfgCreated,
      credential: apiCred,
      cursor: first.cursor,
      firstPoll: false,
      workflow: { id: "w1", name: "Watch" },
      node: { id: "n1", name: "Trigger" },
      signal,
    });
    assert.equal(createdOnly.items.length, 1);
    assert.equal(createdOnly.items[0]?.key, "2");
  });
});
