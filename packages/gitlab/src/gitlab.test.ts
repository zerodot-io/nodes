// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { GITLAB_TOKEN_CREDENTIAL, gitlabAccess } from "./api";
import { gitlabConfig } from "./config";
import { gitlabCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: GITLAB_TOKEN_CREDENTIAL,
  data: { accessToken: "glpat-token", server: "https://gitlab.com/api/v4" },
};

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
    const body = answer.status === 204 ? "" : JSON.stringify(answer.body ?? {});
    return new Response(answer.status === 204 ? null : body, {
      status: answer.status ?? 200,
      headers: answer.status === 204 ? {} : { "content-type": "application/json" },
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("gitlab.api");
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

describe("gitlab config", () => {
  it("checks operation belongs to resource", () => {
    assert.equal(
      gitlabConfig.safeParse({ resource: "project", operation: "create" }).success,
      false,
    );
    assert.equal(gitlabConfig.safeParse({ resource: "project", operation: "list" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["gitlab.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["gitlab.token"],
    );
  });
});

describe("gitlab credential", () => {
  it("needs the right type and token", () => {
    assert.throws(() => gitlabAccess(null), /needs a GitLab credential/);
    assert.throws(
      () => gitlabAccess({ type: GITLAB_TOKEN_CREDENTIAL, data: { accessToken: "" } }),
      /no "accessToken"/,
    );
  });

  it("tests the token", async () => {
    const calls = mockFetch([{ body: { id: 1, username: "me" } }]);
    await gitlabCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/v4/user");
    assert.equal(headersOf(calls[0])["PRIVATE-TOKEN"], "glpat-token");
  });
});

describe("gitlab requests", () => {
  it("builds issue requests", () => {
    const create = buildRequest(
      gitlabConfig.parse({
        resource: "issue",
        operation: "create",
        projectId: "123",
        title: "Bug",
        description: "Details",
      }),
    );
    assert.equal(create.method, "POST");
    assert.equal(create.path, "/projects/123/issues");
    assert.deepEqual(create.body, { title: "Bug", description: "Details" });

    const note = buildRequest(
      gitlabConfig.parse({
        resource: "issue",
        operation: "createNote",
        projectId: "123",
        iid: 7,
        body: "Hello",
      }),
    );
    assert.equal(note.path, "/projects/123/issues/7/notes");
  });

  it("builds merge request and branch requests", () => {
    const mr = buildRequest(
      gitlabConfig.parse({
        resource: "mergeRequest",
        operation: "create",
        projectId: "group/project",
        sourceBranch: "feat",
        targetBranch: "main",
        title: "Add feature",
      }),
    );
    assert.equal(mr.method, "POST");
    assert.equal(mr.path, "/projects/group%2Fproject/merge_requests");
    assert.deepEqual(mr.body, {
      source_branch: "feat",
      target_branch: "main",
      title: "Add feature",
    });

    const branch = buildRequest(
      gitlabConfig.parse({
        resource: "branch",
        operation: "create",
        projectId: "123",
        branch: "feat",
        ref: "main",
      }),
    );
    assert.equal(branch.method, "POST");
    assert.equal(branch.query?.branch, "feat");
    assert.equal(branch.query?.ref, "main");
  });

  it("encodes a project path once, also when it is already encoded", () => {
    const plain = buildRequest(
      gitlabConfig.parse({ resource: "project", operation: "get", projectId: "group/project" }),
    );
    const encoded = buildRequest(
      gitlabConfig.parse({ resource: "project", operation: "get", projectId: "group%2Fproject" }),
    );
    const numeric = buildRequest(
      gitlabConfig.parse({ resource: "project", operation: "get", projectId: "123" }),
    );
    assert.equal(plain.path, "/projects/group%2Fproject");
    assert.equal(encoded.path, "/projects/group%2Fproject");
    assert.equal(numeric.path, "/projects/123");
  });

  it("sends merge request state as close or reopen", () => {
    const update = (state: string) =>
      buildRequest(
        gitlabConfig.parse({
          resource: "mergeRequest",
          operation: "update",
          projectId: "123",
          iid: 7,
          state,
        }),
      ).body;
    assert.deepEqual(update("closed"), { state_event: "close" });
    assert.deepEqual(update("opened"), { state_event: "reopen" });
    assert.deepEqual(update("close"), { state_event: "close" });
    assert.deepEqual(update("reopen"), { state_event: "reopen" });
    assert.deepEqual(update("Closed"), { state_event: "close" });
    assert.deepEqual(update("open"), { state_event: "reopen" });
    assert.deepEqual(update("all"), {});
    assert.throws(() => update("merged"), /opened or closed/);
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () =>
        buildRequest(
          gitlabConfig.parse({ resource: "issue", operation: "create", projectId: "1" }),
        ),
      /needs "title"/,
    );
  });
});

describe("gitlab network calls", () => {
  it("runs list and create", async () => {
    const calls = mockFetch([
      { body: [{ id: 1, iid: 2, title: "Bug" }] },
      { body: { id: 10, iid: 3, title: "New" } },
    ]);

    const list = await run({ resource: "issue", operation: "list", projectId: "123", limit: 10 });
    assert.equal(urlOf(calls[0]).pathname, "/api/v4/projects/123/issues");
    assert.equal(urlOf(calls[0]).searchParams.get("per_page"), "10");
    assert.deepEqual(list, { port: "out", data: [{ id: 1, iid: 2, title: "Bug" }] });

    const create = await run({
      resource: "issue",
      operation: "create",
      projectId: "123",
      title: "New",
    });
    assert.equal(calls[1]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[1]), { title: "New" });
    assert.deepEqual(create, { port: "out", data: { id: 10, iid: 3, title: "New" } });
  });
});
