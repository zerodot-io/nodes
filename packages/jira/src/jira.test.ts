// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  buildBaseUrl,
  callJira,
  callJiraList,
  callJiraTokenList,
  jiraAccess,
  jiraErrorMessage,
  normalizeDomain,
  textToAdf,
  toAdf,
} from "./api";
import { jiraConfig } from "./config";
import { jiraApiTokenCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };

type Cred = { type: string; data: Record<string, unknown> };
const apiTokenCred: Cred = {
  type: "jira.apiToken",
  data: { email: "dev@example.com", apiToken: "secret-token", domain: "acme.atlassian.net" },
};
const oauthCred: Cred = {
  type: "jira.oauth2",
  data: {
    clientId: "id",
    clientSecret: "secret",
    cloudId: "cloud-123",
    accessToken: "oauth-token",
  },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; headers?: Record<string, string> };

function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const body = answer.status === 204 ? null : JSON.stringify(answer.body ?? {});
    return new Response(body, {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, credential: Cred | null = apiTokenCred) => {
  const definition = def("jira.api");
  return await definition.run({
    config: definition.config.parse(config),
    input: null,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

afterEach(() => mock.restoreAll());

describe("jira package", () => {
  it("exports node and credentials", () => {
    assert.deepEqual(
      nodes.map((n) => n.type),
      ["jira.api"],
    );
    assert.deepEqual(
      credentialTypes.map((c) => c.type),
      ["jira.apiToken", "jira.oauth2"],
    );
  });
});

describe("jira config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(jiraConfig.safeParse({ resource: "issue", operation: "getAll" }).success, false);
    assert.equal(
      jiraConfig.safeParse({
        resource: "issue",
        operation: "search",
        jql: "project = PROJ",
      }).success,
      true,
    );
  });

  it("requires create issue fields", () => {
    const missingProject = jiraConfig.safeParse({
      resource: "issue",
      operation: "create",
      summary: "Test",
      issueTypeName: "Task",
    });
    assert.equal(missingProject.success, false);

    const missingType = jiraConfig.safeParse({
      resource: "issue",
      operation: "create",
      projectKey: "PROJ",
      summary: "Test",
    });
    assert.equal(missingType.success, false);
  });

  it("requires assigneeAccountId for assign", () => {
    const result = jiraConfig.safeParse({
      resource: "issue",
      operation: "assign",
      issueIdOrKey: "PROJ-1",
    });
    assert.equal(result.success, false);
  });
});

describe("jira credentials and access", () => {
  it("normalizes domains", () => {
    assert.equal(normalizeDomain("acme"), "acme.atlassian.net");
    assert.equal(normalizeDomain("acme.atlassian.net"), "acme.atlassian.net");
    assert.equal(normalizeDomain("https://acme.atlassian.net"), "acme.atlassian.net");
    assert.equal(normalizeDomain("https://acme.atlassian.net/"), "acme.atlassian.net");
  });

  it("builds base URLs", () => {
    assert.equal(buildBaseUrl(apiTokenCred), "https://acme.atlassian.net/rest/api/3");
    assert.equal(buildBaseUrl(oauthCred), "https://api.atlassian.com/ex/jira/cloud-123/rest/api/3");
  });

  it("creates API token auth header", () => {
    const access = jiraAccess(apiTokenCred);
    assert.equal(access.baseUrl, "https://acme.atlassian.net/rest/api/3");
    assert.equal(
      access.headers.authorization,
      `Basic ${Buffer.from("dev@example.com:secret-token").toString("base64")}`,
    );
  });

  it("creates OAuth2 auth header", () => {
    const access = jiraAccess(oauthCred);
    assert.equal(access.headers.authorization, "Bearer oauth-token");
  });

  it("requires cloudId for OAuth2", () => {
    assert.throws(
      () =>
        jiraAccess({
          type: "jira.oauth2",
          data: { clientId: "id", clientSecret: "s", accessToken: "tok" },
        }),
      /cloudId/,
    );
  });

  it("requires OAuth2 to be connected", () => {
    assert.throws(
      () =>
        jiraAccess({
          type: "jira.oauth2",
          data: { clientId: "id", clientSecret: "s", cloudId: "cloud-123" },
        }),
      /not connected/,
    );
  });

  it("tests credentials with /myself", async () => {
    const calls = mockFetch([{ body: { accountId: "me" } }]);
    await jiraApiTokenCredential.test?.(apiTokenCred as never);
    assert.equal(urlOf(calls[0]).pathname, "/rest/api/3/myself");
    assert.match(String(headersOf(calls[0]).authorization), /^Basic /);
  });
});

describe("jira ADF", () => {
  it("converts plain text to minimal ADF", () => {
    assert.deepEqual(textToAdf("Hello"), {
      type: "doc",
      version: 1,
      content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
    });
  });

  it("passes through ADF objects", () => {
    const doc = { type: "doc", version: 1, content: [] };
    assert.equal(toAdf(doc), doc);
  });

  it("rejects invalid ADF input", () => {
    assert.throws(() => toAdf(123), /ADF/);
  });
});

describe("jira request building", () => {
  it("builds issue create request with ADF description", () => {
    const request = buildRequest(
      jiraConfig.parse({
        resource: "issue",
        operation: "create",
        projectKey: "PROJ",
        issueTypeName: "Task",
        summary: "Do it",
        description: "Hello",
        labels: "a, b",
        priorityName: "High",
      }),
    );
    assert.equal(request.method, "POST");
    assert.equal(request.path, "/issue");
    assert.deepEqual(request.body, {
      fields: {
        project: { key: "PROJ" },
        issuetype: { name: "Task" },
        summary: "Do it",
        description: textToAdf("Hello"),
        labels: ["a", "b"],
        priority: { name: "High" },
      },
    });
  });

  it("builds issue search using /search/jql", () => {
    const request = buildRequest(
      jiraConfig.parse({
        resource: "issue",
        operation: "search",
        jql: "project = PROJ",
        fields: "summary,status",
      }),
    );
    assert.equal(request.method, "GET");
    assert.equal(request.path, "/search/jql");
    assert.equal(request.pageToken, true);
    assert.equal(request.list, true);
    assert.equal(request.query?.jql, "project = PROJ");
    assert.equal(request.query?.fields, "summary,status");
  });

  it("builds project list using /project/search", () => {
    const request = buildRequest(
      jiraConfig.parse({ resource: "project", operation: "getAll", query: "pro" }),
    );
    assert.equal(request.path, "/project/search");
    assert.equal(request.itemsKey, "values");
    assert.equal(request.list, true);
  });

  it("builds comment add with ADF body", () => {
    const request = buildRequest(
      jiraConfig.parse({
        resource: "issueComment",
        operation: "add",
        issueIdOrKey: "PROJ-1",
        commentBody: "Hi",
      }),
    );
    assert.equal(request.method, "POST");
    assert.equal(request.path, "/issue/PROJ-1/comment");
    assert.deepEqual(request.body, { body: textToAdf("Hi") });
  });

  it("builds assign with null for unassign", () => {
    const request = buildRequest(
      jiraConfig.parse({
        resource: "issue",
        operation: "assign",
        issueIdOrKey: "PROJ-1",
        assigneeAccountId: "",
      }),
    );
    assert.deepEqual(request.body, { accountId: null });
  });
});

describe("jira API behavior", () => {
  it("handles 204 responses", async () => {
    mockFetch([{ status: 204 }]);
    const access = jiraAccess(apiTokenCred);
    const result = await callJira(
      access,
      { method: "PUT", path: "/issue/PROJ-1/assignee", body: { accountId: null } },
      options,
    );
    assert.equal(result, null);
  });

  it("parses Jira errors", () => {
    const message = jiraErrorMessage(400, {
      errorMessages: ["Bad request"],
      errors: { summary: "Required" },
    });
    assert.match(message, /Bad request/);
    assert.match(message, /summary: Required/);
  });

  it("retries 429 with Retry-After", async () => {
    const calls = mockFetch([
      { status: 429, body: { errorMessages: ["slow down"] }, headers: { "retry-after": "0" } },
      { body: { ok: true } },
    ]);
    const access = jiraAccess(apiTokenCred);
    const result = await callJira(access, { method: "GET", path: "/myself" }, options);
    assert.deepEqual(result, { ok: true });
    assert.equal(calls.length, 2);
  });

  it("paginates classic startAt/total", async () => {
    const calls = mockFetch([
      {
        body: {
          startAt: 0,
          maxResults: 2,
          total: 3,
          isLast: false,
          values: [{ id: 1 }, { id: 2 }],
        },
      },
      { body: { startAt: 2, maxResults: 2, total: 3, isLast: true, values: [{ id: 3 }] } },
    ]);
    const access = jiraAccess(apiTokenCred);
    const result = await callJiraList(
      access,
      { method: "GET", path: "/project/search", itemsKey: "values" },
      null,
      options,
    );
    assert.deepEqual(result, [{ id: 1 }, { id: 2 }, { id: 3 }]);
    assert.equal(urlOf(calls[0]).searchParams.get("startAt"), "0");
    assert.equal(urlOf(calls[1]).searchParams.get("startAt"), "2");
  });

  it("paginates token-based search", async () => {
    const calls = mockFetch([
      { body: { issues: [{ id: "1" }], isLast: false, nextPageToken: "next" } },
      { body: { issues: [{ id: "2" }], isLast: true } },
    ]);
    const access = jiraAccess(apiTokenCred);
    const result = await callJiraTokenList(
      access,
      { method: "GET", path: "/search/jql", query: { jql: "project=PROJ" }, pageToken: true },
      null,
      options,
    );
    assert.deepEqual(result, [{ id: "1" }, { id: "2" }]);
    assert.equal(urlOf(calls[1]).searchParams.get("nextPageToken"), "next");
  });

  it("uses the user's maxResults as the page size", async () => {
    const calls = mockFetch([{ body: { startAt: 0, total: 0, values: [] } }]);
    await callJiraList(
      jiraAccess(apiTokenCred),
      {
        method: "GET",
        path: "/project/search",
        query: { maxResults: 10 },
        itemsKey: "values",
      },
      50,
      options,
    );
    assert.equal(urlOf(calls[0]).searchParams.get("maxResults"), "10");
  });

  it("uses the user's maxResults for token search too", async () => {
    const calls = mockFetch([{ body: { issues: [], isLast: true } }]);
    await callJiraTokenList(
      jiraAccess(apiTokenCred),
      {
        method: "GET",
        path: "/search/jql",
        query: { jql: "project=PROJ", maxResults: 20 },
        pageToken: true,
      },
      50,
      options,
    );
    assert.equal(urlOf(calls[0]).searchParams.get("maxResults"), "20");
  });

  it("fails when a 2xx answer is not JSON", async () => {
    mock.method(
      globalThis,
      "fetch",
      async () => new Response("<html>login</html>", { status: 200 }),
    );
    await assert.rejects(
      callJira(jiraAccess(apiTokenCred), { method: "GET", path: "/myself" }, options),
      /not JSON/,
    );
  });
});

describe("jira node run", () => {
  it("runs issue get with API token credential", async () => {
    const calls = mockFetch([{ body: { key: "PROJ-1" } }]);
    const result = await run({ resource: "issue", operation: "get", issueIdOrKey: "PROJ-1" });
    assert.deepEqual(result, { port: "out", data: { key: "PROJ-1" } });
    assert.equal(urlOf(calls[0]).pathname, "/rest/api/3/issue/PROJ-1");
    assert.match(String(headersOf(calls[0]).authorization), /^Basic /);
  });

  it("runs issue search with OAuth2 credential and token pagination", async () => {
    const calls = mockFetch([
      { body: { issues: [{ id: "1" }], isLast: false, nextPageToken: "n" } },
      { body: { issues: [{ id: "2" }], isLast: true } },
    ]);
    const result = await run(
      { resource: "issue", operation: "search", jql: "project=PROJ", returnAll: true },
      oauthCred,
    );
    assert.deepEqual(result, { port: "out", data: [{ id: "1" }, { id: "2" }] });
    assert.match(
      urlOf(calls[0]).href,
      /api\.atlassian\.com\/ex\/jira\/cloud-123\/rest\/api\/3\/search\/jql/,
    );
    assert.equal(headersOf(calls[0]).authorization, "Bearer oauth-token");
  });

  it("returns success for 204 node operations", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({
      resource: "issue",
      operation: "assign",
      issueIdOrKey: "PROJ-1",
      assigneeAccountId: "abc",
    });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });
});
