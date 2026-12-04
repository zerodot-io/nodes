// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callPenpot, PENPOT_CREDENTIAL, penpotAccess, penpotErrorOf } from "./api";
import { penpotConfig } from "./config";
import { penpotCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { baseUrl: "https://design.penpot.app", accessToken: "pt-secret-token" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: PENPOT_CREDENTIAL,
  data: { baseUrl: "https://design.penpot.app", accessToken: "pt-secret-token" },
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
    return new Response(answer.status === 204 ? null : body, {
      status: answer.status ?? 200,
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("penpot.api");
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

describe("penpot config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      penpotConfig.safeParse({ resource: "profile", operation: "getTeams" }).success,
      false,
    );
    assert.equal(penpotConfig.safeParse({ resource: "team", operation: "getTeams" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["penpot.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["penpot.api"],
    );
  });

  it("requires IDs and names for relevant operations", () => {
    assert.equal(
      penpotConfig.safeParse({ resource: "project", operation: "getProjects" }).success,
      false,
    );
    assert.equal(
      penpotConfig.safeParse({ resource: "file", operation: "getProjectFiles" }).success,
      false,
    );
    assert.equal(
      penpotConfig.safeParse({ resource: "file", operation: "getFileInfo" }).success,
      false,
    );
    assert.equal(
      penpotConfig.safeParse({ resource: "file", operation: "createFile", projectId: "p1" })
        .success,
      false,
    );
    assert.equal(
      penpotConfig.safeParse({ resource: "file", operation: "renameFile", fileId: "f1" }).success,
      false,
    );
    assert.equal(
      penpotConfig.safeParse({ resource: "file", operation: "deleteFile" }).success,
      false,
    );
  });
});

describe("penpot credential", () => {
  it("needs the right type and required fields", () => {
    assert.throws(() => penpotAccess(null), /needs a Penpot credential/);
    assert.throws(
      () => penpotAccess({ type: PENPOT_CREDENTIAL, data: { baseUrl: " ", accessToken: "x" } }),
      /no "baseUrl"/,
    );
    assert.throws(
      () =>
        penpotAccess({
          type: PENPOT_CREDENTIAL,
          data: { baseUrl: "https://design.penpot.app", accessToken: " " },
        }),
      /no "accessToken"/,
    );
  });

  it("tests the token with the get-profile command", async () => {
    const calls = mockFetch([{ body: { id: "u1", email: "a@example.com" } }]);
    await penpotCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/rpc/command/get-profile");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Token pt-secret-token");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), {});
  });

  it("fails the test with the Penpot message", async () => {
    mockFetch([{ status: 401, body: { message: "invalid token" } }]);
    await assert.rejects(
      Promise.resolve(penpotCredential.test?.(credential as never)),
      /invalid token.*did not accept the access token/,
    );
  });
});

describe("penpot requests", () => {
  it("builds profile and team requests", () => {
    assert.deepEqual(
      buildRequest(penpotConfig.parse({ resource: "profile", operation: "getProfile" })),
      { command: "get-profile", body: {} },
    );
    assert.deepEqual(
      buildRequest(penpotConfig.parse({ resource: "team", operation: "getTeams" })),
      { command: "get-teams", body: {} },
    );
  });

  it("builds project and file requests", () => {
    assert.deepEqual(
      buildRequest(
        penpotConfig.parse({ resource: "project", operation: "getProjects", teamId: "t1" }),
      ),
      { command: "get-projects", body: { teamId: "t1" } },
    );
    assert.deepEqual(
      buildRequest(
        penpotConfig.parse({ resource: "file", operation: "getProjectFiles", projectId: "p1" }),
      ),
      { command: "get-project-files", body: { projectId: "p1" } },
    );
    assert.deepEqual(
      buildRequest(
        penpotConfig.parse({ resource: "file", operation: "getFileInfo", fileId: "f1" }),
      ),
      { command: "get-file-info", body: { id: "f1" } },
    );
  });

  it("builds create, rename, and delete file requests", () => {
    assert.deepEqual(
      buildRequest(
        penpotConfig.parse({
          resource: "file",
          operation: "createFile",
          projectId: "p1",
          name: "My file",
          isShared: true,
        }),
      ),
      { command: "create-file", body: { projectId: "p1", name: "My file", isShared: true } },
    );
    assert.deepEqual(
      buildRequest(
        penpotConfig.parse({
          resource: "file",
          operation: "renameFile",
          fileId: "f1",
          name: "Renamed",
        }),
      ),
      { command: "rename-file", body: { id: "f1", name: "Renamed" } },
    );
    assert.deepEqual(
      buildRequest(penpotConfig.parse({ resource: "file", operation: "deleteFile", fileId: "f1" })),
      { command: "delete-file", body: { id: "f1" } },
    );
  });

  it("omits isShared when false", () => {
    const request = buildRequest(
      penpotConfig.parse({
        resource: "file",
        operation: "createFile",
        projectId: "p1",
        name: "My file",
        isShared: false,
      }),
    );
    assert.deepEqual(request.body, { projectId: "p1", name: "My file" });
  });
});

describe("penpot network calls", () => {
  it("sends Token auth and JSON body", async () => {
    const calls = mockFetch([{ body: { id: "p1", name: "Project" } }]);
    const result = await run({
      resource: "project",
      operation: "getProjects",
      teamId: "team-1",
    });

    assert.equal(calls[0]?.url, "https://design.penpot.app/api/rpc/command/get-projects");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Token pt-secret-token");
    assert.equal(headersOf(calls[0]).accept, "application/json");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { teamId: "team-1" });
    assert.deepEqual(result, { port: "out", data: { id: "p1", name: "Project" } });
  });

  it("runs file operations", async () => {
    const calls = mockFetch([
      { body: [{ id: "f1" }] },
      { body: { id: "f1", name: "File" } },
      { body: { id: "f2", name: "New" } },
      { body: { id: "f1", name: "Renamed" } },
      { body: null, status: 204 },
    ]);

    await run({ resource: "file", operation: "getProjectFiles", projectId: "p1" });
    await run({ resource: "file", operation: "getFileInfo", fileId: "f1" });
    await run({
      resource: "file",
      operation: "createFile",
      projectId: "p1",
      name: "New",
      isShared: false,
    });
    await run({ resource: "file", operation: "renameFile", fileId: "f1", name: "Renamed" });
    const deleted = await run({ resource: "file", operation: "deleteFile", fileId: "f1" });

    assert.equal(urlOf(calls[0]).pathname, "/api/rpc/command/get-project-files");
    assert.equal(urlOf(calls[1]).pathname, "/api/rpc/command/get-file-info");
    assert.equal(urlOf(calls[2]).pathname, "/api/rpc/command/create-file");
    assert.equal(urlOf(calls[3]).pathname, "/api/rpc/command/rename-file");
    assert.equal(urlOf(calls[4]).pathname, "/api/rpc/command/delete-file");
    assert.deepEqual(bodyOf(calls[1]), { id: "f1" });
    assert.deepEqual(bodyOf(calls[2]), { projectId: "p1", name: "New" });
    assert.deepEqual(deleted, { port: "out", data: { success: true } });
  });

  it("returns success for an empty answer", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({ resource: "profile", operation: "getProfile" });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("maps Penpot error messages and status hints", async () => {
    mockFetch([{ status: 403, body: { message: "Forbidden" } }]);
    await assert.rejects(
      run({ resource: "profile", operation: "getProfile" }),
      /Forbidden.*denied this action/,
    );

    mockFetch([{ status: 404, body: { message: "Not found" } }]);
    await assert.rejects(
      run({ resource: "file", operation: "getFileInfo", fileId: "missing" }),
      /Not found.*Check the IDs and names/,
    );
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([{ status: 401, body: { message: "Unauthorized" } }]);
    await assert.rejects(callPenpot(access, "get-profile", {}, options), (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      assert.doesNotMatch(message, /pt-secret-token/);
      assert.match(message, /did not accept the access token/);
      return true;
    });
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "profile", operation: "getProfile" }, null),
      /needs a Penpot credential/,
    );
  });
});

describe("penpot error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = penpotErrorOf("POST /api/rpc/command/get-profile", 403, { message: "Forbidden" });
    assert.match(error.message, /Forbidden/);
    assert.doesNotMatch(error.message, /pt-secret-token/);
    assert.equal(error.status, 403);
  });
});
