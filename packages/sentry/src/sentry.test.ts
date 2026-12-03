// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { SENTRY_TOKEN_CREDENTIAL, sentryAccess } from "./api";
import { sentryConfig } from "./config";
import { sentryCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: SENTRY_TOKEN_CREDENTIAL,
  data: { authToken: "sentry-token", server: "https://sentry.io" },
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
  const definition = def("sentry.api");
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

describe("sentry config", () => {
  it("checks operation belongs to resource", () => {
    assert.equal(
      sentryConfig.safeParse({ resource: "organization", operation: "delete" }).success,
      false,
    );
    assert.equal(sentryConfig.safeParse({ resource: "issue", operation: "list" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["sentry.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["sentry.token"],
    );
  });
});

describe("sentry credential", () => {
  it("needs the right type and token", () => {
    assert.throws(() => sentryAccess(null), /needs a Sentry credential/);
    assert.throws(
      () => sentryAccess({ type: SENTRY_TOKEN_CREDENTIAL, data: { authToken: "" } }),
      /no "authToken"/,
    );
  });

  it("tests the token", async () => {
    const calls = mockFetch([{ body: [{ slug: "my-org" }] }]);
    await sentryCredential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/api/0/organizations/");
    assert.equal(headersOf(calls[0]).authorization, "Bearer sentry-token");
  });
});

describe("sentry requests", () => {
  it("builds requests", () => {
    const listIssues = buildRequest(
      sentryConfig.parse({
        resource: "issue",
        operation: "list",
        organizationSlug: "my-org",
        projectSlug: "my-project",
        query: "is:unresolved",
      }),
    );
    assert.equal(listIssues.method, "GET");
    assert.equal(listIssues.path, "/api/0/projects/my-org/my-project/issues/");
    assert.equal(listIssues.query?.query, "is:unresolved");
    assert.equal(listIssues.list, true);

    const update = buildRequest(
      sentryConfig.parse({
        resource: "issue",
        operation: "update",
        issueId: "123",
        status: "resolved",
      }),
    );
    assert.equal(update.method, "PUT");
    assert.equal(update.path, "/api/0/issues/123/");
    assert.deepEqual(update.body, { status: "resolved" });
  });

  it("fails for missing required fields", () => {
    assert.throws(
      () => buildRequest(sentryConfig.parse({ resource: "issue", operation: "get" })),
      /needs "issueId"/,
    );
  });
});

describe("sentry network calls", () => {
  it("runs list and update", async () => {
    const calls = mockFetch([
      { body: [{ id: "1", title: "Error" }] },
      { body: { id: "1", status: "resolved" } },
    ]);

    const list = await run({
      resource: "issue",
      operation: "list",
      organizationSlug: "my-org",
      projectSlug: "my-project",
      limit: 10,
    });
    assert.equal(urlOf(calls[0]).pathname, "/api/0/projects/my-org/my-project/issues/");
    assert.equal(urlOf(calls[0]).searchParams.get("per_page"), "10");
    assert.deepEqual(list, { port: "out", data: [{ id: "1", title: "Error" }] });

    const update = await run({
      resource: "issue",
      operation: "update",
      issueId: "1",
      status: "resolved",
    });
    assert.equal(calls[1]?.init.method, "PUT");
    assert.deepEqual(bodyOf(calls[1]), { status: "resolved" });
    assert.deepEqual(update, { port: "out", data: { id: "1", status: "resolved" } });
  });
});
