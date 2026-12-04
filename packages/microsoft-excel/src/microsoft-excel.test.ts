// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  callGraph,
  clearTokenCache,
  EXCEL_OAUTH2_CREDENTIAL,
  excelToken,
  graphError,
  graphUrl,
  microsoftTokenUrl,
} from "./api";
import { microsoftExcelConfig } from "./config";
import { microsoftExcelOAuth2Credential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest, workbookPrefix } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: EXCEL_OAUTH2_CREDENTIAL,
  data: {
    tenant: "common",
    clientId: "client-id",
    clientSecret: "client-secret",
    accessToken: "ms-secret-token",
    refreshToken: "refresh-token",
    expiresAt: "2099-01-01T00:00:00.000Z",
  },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; text?: string; headers?: Record<string, string> };

function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const body = answer.text ?? (answer.status === 204 ? "" : JSON.stringify(answer.body ?? {}));
    return new Response(answer.status === 204 ? null : body, {
      status: answer.status ?? 200,
      headers: {
        "content-type": "application/json",
        ...(answer.headers ?? {}),
      },
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("microsoft_excel.api");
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

beforeEach(() => clearTokenCache());
afterEach(() => mock.restoreAll());

describe("microsoft excel config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      microsoftExcelConfig.safeParse({ resource: "worksheet", operation: "get", itemId: "id" })
        .success,
      false,
    );
    assert.equal(
      microsoftExcelConfig.safeParse({ resource: "worksheet", operation: "list", itemId: "id" })
        .success,
      true,
    );
  });

  it("requires a workbook locator", () => {
    assert.equal(
      microsoftExcelConfig.safeParse({ resource: "worksheet", operation: "list" }).success,
      false,
    );
    assert.equal(
      microsoftExcelConfig.safeParse({
        resource: "worksheet",
        operation: "list",
        itemPath: "/book.xlsx",
      }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["microsoft_excel.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["microsoft_excel.oauth2"],
    );
  });
});

describe("microsoft excel credential", () => {
  it("has Microsoft OAuth2 endpoints with tenant", () => {
    const oauth2 = microsoftExcelOAuth2Credential.oauth2;
    assert.ok(oauth2 && typeof oauth2 === "function");
    const config = oauth2({ tenant: "contoso" });
    assert.ok(config);
    assert.equal(config.authUrl, "https://login.microsoftonline.com/contoso/oauth2/v2.0/authorize");
    assert.equal(config.tokenUrl, "https://login.microsoftonline.com/contoso/oauth2/v2.0/token");
    assert.deepEqual(config.scopes, ["offline_access", "Files.ReadWrite"]);
    assert.equal(config.pkce, true);
    assert.equal(config.authentication, "body");
  });

  it("tests the credential with the me endpoint", async () => {
    const calls = mockFetch([{ body: { id: "u1", displayName: "User" } }]);
    await microsoftExcelOAuth2Credential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v1.0/me");
    assert.equal(urlOf(calls[0]).searchParams.get("$select"), "id,displayName");
    assert.equal(headersOf(calls[0]).authorization, "Bearer ms-secret-token");
  });
});

describe("microsoft excel requests", () => {
  it("builds workbook prefixes", () => {
    assert.equal(
      workbookPrefix({ itemId: "id1", itemPath: undefined }),
      "/me/drive/items/id1/workbook",
    );
    assert.equal(
      workbookPrefix({ itemId: undefined, itemPath: "/Documents/My Book.xlsx" }),
      "/me/drive/root:/Documents/My%20Book.xlsx:/workbook",
    );
  });

  it("lists worksheets", () => {
    const request = buildRequest(
      microsoftExcelConfig.parse({ resource: "worksheet", operation: "list", itemId: "id1" }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/me/drive/items/id1/workbook/worksheets",
      action: "list worksheets",
    });
  });

  it("gets a used range", () => {
    const request = buildRequest(
      microsoftExcelConfig.parse({
        resource: "worksheet",
        operation: "getUsedRange",
        itemId: "id1",
        worksheet: "Sheet1",
        valuesOnly: true,
      }),
    );
    assert.equal(request.method, "GET");
    assert.equal(
      request.path,
      "/me/drive/items/id1/workbook/worksheets/Sheet1/usedRange(valuesOnly=true)",
    );
  });

  it("adds a worksheet", () => {
    const request = buildRequest(
      microsoftExcelConfig.parse({
        resource: "worksheet",
        operation: "add",
        itemId: "id1",
        name: "New Sheet",
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/me/drive/items/id1/workbook/worksheets/add",
      body: { name: "New Sheet" },
      action: "add a worksheet",
    });
  });

  it("lists tables and table rows", () => {
    const tables = buildRequest(
      microsoftExcelConfig.parse({ resource: "table", operation: "list", itemId: "id1" }),
    );
    assert.equal(tables.path, "/me/drive/items/id1/workbook/tables");

    const rows = buildRequest(
      microsoftExcelConfig.parse({
        resource: "table",
        operation: "listRows",
        itemId: "id1",
        table: "Table1",
        top: 50,
      }),
    );
    assert.equal(rows.path, "/me/drive/items/id1/workbook/tables/Table1/rows");
    assert.deepEqual(rows.query, { $top: 50 });
  });

  it("adds table rows", () => {
    const request = buildRequest(
      microsoftExcelConfig.parse({
        resource: "table",
        operation: "addRows",
        itemId: "id1",
        table: "Table1",
        values: [
          [1, "A"],
          [2, "B"],
        ],
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/me/drive/items/id1/workbook/tables/Table1/rows",
      body: {
        values: [
          [1, "A"],
          [2, "B"],
        ],
      },
      action: "add table rows",
    });
  });

  it("gets and updates a range", () => {
    const get = buildRequest(
      microsoftExcelConfig.parse({
        resource: "range",
        operation: "get",
        itemId: "id1",
        worksheet: "Sheet1",
        range: "A1:B2",
      }),
    );
    assert.equal(get.path, "/me/drive/items/id1/workbook/worksheets/Sheet1/range(address='A1:B2')");

    const update = buildRequest(
      microsoftExcelConfig.parse({
        resource: "range",
        operation: "update",
        itemId: "id1",
        worksheet: "Sheet1",
        range: "A1:B2",
        values: [
          [1, 2],
          [3, 4],
        ],
      }),
    );
    assert.equal(update.method, "PATCH");
    assert.deepEqual(update.body, {
      values: [
        [1, 2],
        [3, 4],
      ],
    });
  });

  it("encodes worksheet and table names", () => {
    const request = buildRequest(
      microsoftExcelConfig.parse({
        resource: "range",
        operation: "get",
        itemId: "id1",
        worksheet: "My {Sheet}",
        range: "A1",
      }),
    );
    assert.match(request.path, /worksheets\/My%20%7BSheet%7D\/range/);
  });
});

describe("microsoft excel api", () => {
  it("builds graph urls", () => {
    assert.equal(
      graphUrl({ path: "/me", query: { $select: "id,displayName" } }),
      "https://graph.microsoft.com/v1.0/me?%24select=id%2CdisplayName",
    );
  });

  it("maps graph errors", () => {
    const error = graphError(
      403,
      { error: { code: "AccessDenied", message: "Nope" } },
      "get the range",
    );
    assert.match(error.message, /could not get the range \(403 AccessDenied\): Nope/);
    assert.match(error.message, /Files.ReadWrite/);
  });

  it("retries 429 responses with Retry-After", async () => {
    const calls = mockFetch([
      {
        status: 429,
        body: { error: { code: "TooManyRequests", message: "slow down" } },
        headers: { "retry-after": "0" },
      },
      { body: { value: [] } },
    ]);
    const result = await callGraph(
      "token",
      { method: "GET", path: "/me/drive/items/id1/workbook/worksheets", action: "list worksheets" },
      options,
    );
    assert.deepEqual(result, { value: [] });
    assert.equal(calls.length, 2);
  });

  it("refreshes an expired token", async () => {
    const calls = mockFetch([
      { body: { access_token: "new-token", expires_in: 3600 } },
      { body: { value: [{ id: "1", name: "Sheet1" }] } },
    ]);
    const cred: Cred = {
      type: EXCEL_OAUTH2_CREDENTIAL,
      data: {
        tenant: "common",
        clientId: "client-id",
        clientSecret: "client-secret",
        refreshToken: "refresh-token",
        expiresAt: "2000-01-01T00:00:00.000Z",
      },
    };
    const token = await excelToken(cred, options);
    assert.equal(token, "new-token");
    assert.equal(calls[0]?.url, microsoftTokenUrl("common"));
    const form = new URLSearchParams(String(calls[0]?.init.body));
    assert.equal(form.get("grant_type"), "refresh_token");
    assert.equal(form.get("client_id"), "client-id");
    assert.equal(form.get("client_secret"), "client-secret");
    assert.equal(form.get("refresh_token"), "refresh-token");

    await callGraph(
      token,
      { method: "GET", path: "/me/drive/items/id1/workbook/worksheets", action: "list worksheets" },
      options,
    );
    assert.equal(headersOf(calls[1]).authorization, "Bearer new-token");
  });

  it("never leaks the token in errors", async () => {
    mockFetch([
      { status: 401, body: { error: { code: "InvalidAuthenticationToken", message: "bad" } } },
    ]);
    await assert.rejects(
      callGraph(
        "ms-secret-token",
        { method: "GET", path: "/me", action: "check the credential" },
        options,
      ),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /ms-secret-token/);
        assert.match(message, /InvalidAuthenticationToken/);
        return true;
      },
    );
  });
});

describe("microsoft excel node", () => {
  it("runs a range update", async () => {
    const calls = mockFetch([{ body: { address: "Sheet1!A1:B2" } }]);
    const result = await run({
      resource: "range",
      operation: "update",
      itemId: "id1",
      worksheet: "Sheet1",
      range: "A1:B2",
      values: [
        [1, 2],
        [3, 4],
      ],
    });
    assert.equal(calls[0]?.init.method, "PATCH");
    assert.equal(
      decodeURIComponent(urlOf(calls[0]).pathname),
      "/v1.0/me/drive/items/id1/workbook/worksheets/Sheet1/range(address='A1:B2')",
    );
    assert.deepEqual(bodyOf(calls[0]), {
      values: [
        [1, 2],
        [3, 4],
      ],
    });
    assert.deepEqual(result, { port: "out", data: { address: "Sheet1!A1:B2" } });
  });

  it("runs table add rows", async () => {
    const calls = mockFetch([{ body: { index: 0 } }]);
    const result = await run({
      resource: "table",
      operation: "addRows",
      itemId: "id1",
      table: "Table1",
      values: [["a", "b"]],
    });
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(urlOf(calls[0]).pathname, "/v1.0/me/drive/items/id1/workbook/tables/Table1/rows");
    assert.deepEqual(bodyOf(calls[0]), { values: [["a", "b"]] });
    assert.deepEqual(result, { port: "out", data: { index: 0 } });
  });

  it("paginates table rows when returnAll is true", async () => {
    const calls = mockFetch([
      {
        body: { value: [{ index: 0 }], "@odata.nextLink": "https://graph.microsoft.com/v1.0/next" },
      },
      { body: { value: [{ index: 1 }] } },
    ]);
    const result = await run({
      resource: "table",
      operation: "listRows",
      itemId: "id1",
      table: "Table1",
      returnAll: true,
    });
    assert.equal(calls.length, 2);
    assert.equal(calls[1]?.url, "https://graph.microsoft.com/v1.0/next");
    assert.deepEqual(result, { port: "out", data: { value: [{ index: 0 }, { index: 1 }] } });
  });
});
