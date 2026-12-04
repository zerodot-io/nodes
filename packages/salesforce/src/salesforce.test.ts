// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  callSalesforce,
  DEFAULT_API_VERSION,
  querySalesforce,
  resolveInstanceUrl,
  SALESFORCE_OAUTH2_CREDENTIAL,
  salesforceAccess,
  salesforceErrorOf,
} from "./api";
import { salesforceConfig } from "./config";
import { salesforceOAuth2, salesforceOAuth2Credential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
type Cred = { type: string; data: Record<string, unknown> };

const credential: Cred = {
  type: SALESFORCE_OAUTH2_CREDENTIAL,
  data: {
    accessToken: "sf-token",
    instanceUrl: "https://acme.my.salesforce.com",
  },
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
    if (answer.status === 204) {
      return new Response(null, { status: 204 });
    }
    const body = answer.text ?? JSON.stringify(answer.body ?? {});
    return new Response(body, { status: answer.status ?? 200 });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("salesforce.api");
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

describe("salesforce config", () => {
  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["salesforce.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      [SALESFORCE_OAUTH2_CREDENTIAL],
    );
  });

  it("rejects unknown operation for resource", () => {
    assert.equal(
      salesforceConfig.safeParse({ resource: "query", operation: "create" }).success,
      false,
    );
    assert.equal(
      salesforceConfig.safeParse({ resource: "account", operation: "getMany" }).success,
      true,
    );
  });

  it("requires sObjectName for sobject operations", () => {
    const result = salesforceConfig.safeParse({
      resource: "sobject",
      operation: "get",
      recordId: "001xx",
    });
    assert.equal(result.success, false);
  });

  it("requires soql for query execute", () => {
    const result = salesforceConfig.safeParse({ resource: "query", operation: "execute" });
    assert.equal(result.success, false);
  });
});

describe("salesforce credential", () => {
  it("builds environment-aware OAuth2 endpoints", () => {
    assert.deepEqual(salesforceOAuth2({ environment: "production" }), {
      authUrl: "https://login.salesforce.com/services/oauth2/authorize",
      tokenUrl: "https://login.salesforce.com/services/oauth2/token",
      scopes: ["api", "refresh_token"],
      authentication: "body",
      pkce: true,
    });
    assert.equal(
      salesforceOAuth2({ environment: "sandbox" }).authUrl,
      "https://test.salesforce.com/services/oauth2/authorize",
    );
  });

  it("resolves instanceUrl from instanceUrl or instance_url", () => {
    assert.equal(resolveInstanceUrl(credential), "https://acme.my.salesforce.com");
    assert.equal(
      resolveInstanceUrl({
        data: { accessToken: "x", instance_url: "https://acme.my.salesforce.com/" },
      }),
      "https://acme.my.salesforce.com",
    );
  });

  it("lets the user enter the instance URL, and only over https", () => {
    // zerodot does not copy instance_url from the token answer, so the form must show the field.
    assert.equal(salesforceOAuth2Credential.serverFields?.includes("instanceUrl"), false);
    assert.throws(
      () => resolveInstanceUrl({ data: { instanceUrl: "http://acme.my.salesforce.com" } }),
      /https/,
    );
  });

  it("fails clearly when instanceUrl is missing", () => {
    assert.throws(
      () => resolveInstanceUrl({ data: { accessToken: "x" } }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /needs an "instanceUrl"/);
        assert.match(error.message, /Set the Instance URL field/);
        return true;
      },
    );
  });

  it("tests the credential with an authenticated call", async () => {
    const calls = mockFetch([{ body: { limits: {} } }]);
    await salesforceOAuth2Credential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, `/services/data/v${DEFAULT_API_VERSION}/limits`);
    assert.equal(headersOf(calls[0]).authorization, "Bearer sf-token");
  });

  it("fails test when instanceUrl is missing", async () => {
    await assert.rejects(
      Promise.resolve(
        salesforceOAuth2Credential.test?.({
          type: SALESFORCE_OAUTH2_CREDENTIAL,
          data: { accessToken: "sf-token" },
        } as never),
      ),
      /needs an "instanceUrl"/,
    );
  });
});

describe("salesforce api", () => {
  it("builds access from credential", () => {
    assert.deepEqual(salesforceAccess(credential), {
      token: "sf-token",
      instanceUrl: "https://acme.my.salesforce.com",
      apiVersion: DEFAULT_API_VERSION,
    });
  });

  it("maps Salesforce array errors", () => {
    const error = salesforceErrorOf("create the Account record", 400, [
      {
        message: "Required fields are missing: [Name]",
        errorCode: "REQUIRED_FIELD_MISSING",
        fields: ["Name"],
      },
    ]);
    assert.match(error.message, /REQUIRED_FIELD_MISSING/);
    assert.match(error.message, /Name/);
    assert.equal(error.status, 400);
  });

  it("handles 204 responses", async () => {
    mockFetch([{ status: 204 }]);
    const result = await callSalesforce(
      salesforceAccess(credential),
      {
        method: "DELETE",
        path: "/services/data/v60.0/sobjects/Account/001",
        action: "delete the Account record",
      },
      options,
    );
    assert.equal(result, null);
  });

  it("paginates query results through nextRecordsUrl", async () => {
    const calls = mockFetch([
      {
        body: {
          done: false,
          nextRecordsUrl: "/services/data/v60.0/query/01gNEXT-2000",
          records: [{ Id: "1" }],
        },
      },
      {
        body: {
          done: true,
          records: [{ Id: "2" }],
        },
      },
    ]);
    const records = await querySalesforce(salesforceAccess(credential), "SELECT Id FROM Account", {
      ...options,
      limit: null,
    });
    assert.deepEqual(records, [{ Id: "1" }, { Id: "2" }]);
    assert.equal(urlOf(calls[0]).pathname, "/services/data/v60.0/query");
    assert.equal(urlOf(calls[0]).searchParams.get("q"), "SELECT Id FROM Account");
    assert.equal(urlOf(calls[1]).pathname, "/services/data/v60.0/query/01gNEXT-2000");
  });
});

describe("salesforce requests", () => {
  it("builds create request", () => {
    const request = buildRequest(
      salesforceConfig.parse({
        resource: "account",
        operation: "create",
        fields: { Name: "Acme" },
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/services/data/v60.0/sobjects/Account",
      body: { Name: "Acme" },
      action: "create the Account record",
    });
  });

  it("builds get request with encoded id", () => {
    const request = buildRequest(
      salesforceConfig.parse({
        resource: "contact",
        operation: "get",
        recordId: "003/a b",
      }),
    );
    assert.equal(request.method, "GET");
    assert.equal(request.path, "/services/data/v60.0/sobjects/Contact/003%2Fa%20b");
  });

  it("builds update and delete requests", () => {
    const update = buildRequest(
      salesforceConfig.parse({
        resource: "lead",
        operation: "update",
        recordId: "00Q1",
        fields: { Company: "Acme" },
      }),
    );
    assert.equal(update.method, "PATCH");
    assert.equal(update.path, "/services/data/v60.0/sobjects/Lead/00Q1");

    const del = buildRequest(
      salesforceConfig.parse({
        resource: "opportunity",
        operation: "delete",
        recordId: "0061",
      }),
    );
    assert.equal(del.method, "DELETE");
    assert.equal(del.path, "/services/data/v60.0/sobjects/Opportunity/0061");
  });

  it("builds sobject requests", () => {
    const request = buildRequest(
      salesforceConfig.parse({
        resource: "sobject",
        operation: "create",
        sObjectName: "MyObject__c",
        fields: { Name: "x" },
      }),
    );
    assert.equal(request.path, "/services/data/v60.0/sobjects/MyObject__c");
  });

  it("builds query execute request", () => {
    const request = buildRequest(
      salesforceConfig.parse({
        resource: "query",
        operation: "execute",
        soql: "SELECT Id FROM Account",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/services/data/v60.0/query",
      query: { q: "SELECT Id FROM Account" },
      action: "run the query",
    });
  });

  it("builds default getMany query", () => {
    const request = buildRequest(
      salesforceConfig.parse({ resource: "account", operation: "getMany" }),
    );
    assert.equal(request.method, "GET");
    assert.match(String(request.query?.q), /FROM Account/);
  });
});

describe("salesforce node run", () => {
  it("creates a record", async () => {
    const calls = mockFetch([{ body: { id: "001xx", success: true, errors: [] } }]);
    const result = await run({
      resource: "account",
      operation: "create",
      fields: { Name: "Acme" },
    });
    assert.deepEqual(result, { port: "out", data: { id: "001xx", success: true, errors: [] } });
    assert.equal(urlOf(calls[0]).pathname, "/services/data/v60.0/sobjects/Account");
    assert.deepEqual(bodyOf(calls[0]), { Name: "Acme" });
  });

  it("returns success for 204 delete", async () => {
    mockFetch([{ status: 204 }]);
    const result = await run({
      resource: "contact",
      operation: "delete",
      recordId: "003xx",
    });
    assert.deepEqual(result, { port: "out", data: { success: true, id: "003xx" } });
  });

  it("runs getMany with pagination limit", async () => {
    const calls = mockFetch([
      {
        body: {
          done: false,
          nextRecordsUrl: "/services/data/v60.0/query/next",
          records: [{ Id: "1" }, { Id: "2" }],
        },
      },
      { body: { done: true, records: [{ Id: "3" }] } },
    ]);
    const result = await run({
      resource: "account",
      operation: "getMany",
      returnAll: false,
      limit: 2,
    });
    assert.deepEqual(result, { port: "out", data: [{ Id: "1" }, { Id: "2" }] });
    assert.equal(calls.length, 1);
  });

  it("executes query", async () => {
    mockFetch([{ body: { done: true, records: [{ Id: "001" }] } }]);
    const result = await run({
      resource: "query",
      operation: "execute",
      soql: "SELECT Id FROM Account",
      returnAll: true,
    });
    assert.deepEqual(result, { port: "out", data: [{ Id: "001" }] });
  });
});
