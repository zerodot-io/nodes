// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callZoho, callZohoList, ZohoCrmError, zohoAccess, zohoErrorOf } from "./api";
import { zohoCrmConfig } from "./config";
import { OAUTH2_SCOPES, zohoOAuth2 } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: "zoho-crm.oauth2",
  data: {
    region: "us",
    clientId: "id",
    clientSecret: "secret",
    accessToken: "tok",
    apiDomain: "https://www.zohoapis.com",
  },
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
    const body = answer.status === 204 ? null : JSON.stringify(answer.body ?? {});
    return new Response(body, { status: answer.status ?? 200 });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const urlOf = (call: Call | undefined): URL => new URL(call?.url ?? "");

const run = async (config: Record<string, unknown>) => {
  const definition = def("zoho-crm.api");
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

const build = (config: Record<string, unknown>) => buildRequest(zohoCrmConfig.parse(config));

afterEach(() => mock.restoreAll());

describe("zoho access", () => {
  it("reads token and api domain, defaulting from region", () => {
    assert.deepEqual(zohoAccess(credential), {
      token: "tok",
      apiDomain: "https://www.zohoapis.com",
    });
    assert.deepEqual(
      zohoAccess({
        type: "zoho-crm.oauth2",
        data: { accessToken: "a", region: "eu" },
      }),
      { token: "a", apiDomain: "https://www.zohoapis.eu" },
    );
  });

  it("rejects missing credential or token without leaking secrets", () => {
    assert.throws(() => zohoAccess(null), /Zoho CRM OAuth2 credential/);
    assert.throws(
      () => zohoAccess({ type: "zoho-crm.oauth2", data: { region: "us" } }),
      /not connected/,
    );
  });

  it("sends Zoho-oauthtoken header and no token in URL", async () => {
    const calls = mockFetch([{ body: { data: [] } }]);
    await callZoho(
      { token: "secret-token", apiDomain: "https://www.zohoapis.com" },
      { method: "GET", path: "/crm/v8/Leads", query: { fields: "Last_Name" } },
      options,
    );
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, "Zoho-oauthtoken secret-token");
    assert.equal(urlOf(calls[0]).searchParams.get("fields"), "Last_Name");
    assert.equal(urlOf(calls[0]).searchParams.get("access_token"), null);
    assert.equal(calls[0]?.url.includes("secret-token"), false);
  });

  it("returns null for 204 and maps errors without token", async () => {
    mockFetch([
      { status: 204 },
      { status: 401, body: { code: "INVALID_TOKEN", message: "invalid oauth token" } },
    ]);
    assert.equal(
      await callZoho(
        { token: "secret-tok-123", apiDomain: "https://www.zohoapis.com" },
        { method: "GET", path: "/crm/v8/Leads/search", query: { word: "x" } },
        options,
      ),
      null,
    );
    await assert.rejects(
      callZoho(
        { token: "secret-tok-123", apiDomain: "https://www.zohoapis.com" },
        { method: "GET", path: "/crm/v8/Leads" },
        options,
      ),
      (error: unknown) =>
        error instanceof ZohoCrmError &&
        error.status === 401 &&
        /invalid oauth token/i.test(error.message) &&
        !error.message.includes("secret-tok-123"),
    );
  });
});

describe("zoho oauth2 and credential", () => {
  it("builds region-specific auth/token URLs and scopes", () => {
    const us = zohoOAuth2({ region: "us" });
    const eu = zohoOAuth2({ region: "eu" });
    assert.equal(us.authUrl, "https://accounts.zoho.com/oauth/v2/auth");
    assert.equal(us.tokenUrl, "https://accounts.zoho.com/oauth/v2/token");
    assert.equal(eu.authUrl, "https://accounts.zoho.eu/oauth/v2/auth");
    assert.equal(eu.tokenUrl, "https://accounts.zoho.eu/oauth/v2/token");
    assert.deepEqual(us.scopes, OAUTH2_SCOPES);
    assert.ok(OAUTH2_SCOPES.includes("ZohoCRM.users.READ"));
  });

  it("exposes credential with OAuth2 and server fields", () => {
    const cred = credentialTypes.find((entry) => entry.type === "zoho-crm.oauth2");
    assert.ok(cred);
    assert.equal(typeof cred.oauth2, "function");
    assert.deepEqual(cred.secretFields, ["clientSecret", "accessToken", "refreshToken"]);
    assert.ok(cred.serverFields?.includes("accessToken"));
    assert.ok(cred.serverFields?.includes("refreshToken"));
    assert.ok(cred.serverFields?.includes("apiDomain"));
  });
});

describe("buildRequest", () => {
  it("builds get/list/create/update/delete/search requests", () => {
    assert.deepEqual(build({ resource: "lead", operation: "get", id: "1" }), {
      call: { method: "GET", path: "/crm/v8/Leads/1" },
    });

    const list = build({ resource: "contact", operation: "getAll", fields: "Last_Name,Email" });
    assert.equal(list.list, true);
    assert.deepEqual(list.call, {
      method: "GET",
      path: "/crm/v8/Contacts",
      query: { fields: "Last_Name,Email" },
    });

    const create = build({
      resource: "account",
      operation: "create",
      record: { Account_Name: "Acme" },
    });
    assert.deepEqual(create.call, {
      method: "POST",
      path: "/crm/v8/Accounts",
      body: { data: [{ Account_Name: "Acme" }] },
    });

    const update = build({
      resource: "deal",
      operation: "update",
      id: "9",
      record: { Stage: "Closed Won" },
    });
    assert.deepEqual(update.call, {
      method: "PUT",
      path: "/crm/v8/Deals/9",
      body: { data: [{ Stage: "Closed Won" }] },
    });

    assert.deepEqual(build({ resource: "lead", operation: "delete", ids: "1,2" }), {
      call: { method: "DELETE", path: "/crm/v8/Leads", query: { ids: "1,2" } },
    });

    const search = build({
      resource: "contact",
      operation: "search",
      searchBy: "email",
      email: "a@example.com",
    });
    assert.equal(search.list, true);
    assert.deepEqual(search.call, {
      method: "GET",
      path: "/crm/v8/Contacts/search",
      query: { email: "a@example.com" },
    });
  });

  it("uses default list fields when omitted and validates required fields", () => {
    const list = build({ resource: "deal", operation: "getAll" });
    assert.equal(list.call.query?.fields, "Deal_Name,Stage,Amount,Closing_Date");
    assert.throws(() => build({ resource: "lead", operation: "get" }), /id/);
    assert.throws(() => build({ resource: "lead", operation: "delete" }), /ids/);
    assert.throws(
      () => build({ resource: "lead", operation: "search", searchBy: "criteria" }),
      /criteria/,
    );
  });
});

describe("callZohoList", () => {
  it("paginates by page and more_records", async () => {
    const calls = mockFetch([
      { body: { data: [{ id: "1" }], info: { more_records: true, page: 1, per_page: 1 } } },
      { body: { data: [{ id: "2" }], info: { more_records: false, page: 2, per_page: 1 } } },
    ]);
    const items = await callZohoList(
      { token: "tok", apiDomain: "https://www.zohoapis.com" },
      { method: "GET", path: "/crm/v8/Leads", query: { fields: "Last_Name" } },
      null,
      options,
    );
    assert.deepEqual(items, [{ id: "1" }, { id: "2" }]);
    assert.equal(urlOf(calls[0]).searchParams.get("page"), "1");
    assert.equal(urlOf(calls[1]).searchParams.get("page"), "2");
  });

  it("uses next_page_token when provided and handles 204 search", async () => {
    const calls = mockFetch([
      { body: { data: [{ id: "1" }], info: { more_records: true, next_page_token: "npt" } } },
      { body: { data: [{ id: "2" }], info: { more_records: false } } },
    ]);
    const items = await callZohoList(
      { token: "tok", apiDomain: "https://www.zohoapis.com" },
      { method: "GET", path: "/crm/v8/Contacts/search", query: { word: "a" } },
      null,
      options,
    );
    assert.deepEqual(items, [{ id: "1" }, { id: "2" }]);
    assert.equal(urlOf(calls[1]).searchParams.get("page_token"), "npt");

    mock.restoreAll();
    mockFetch([{ status: 204 }]);
    const empty = await callZohoList(
      { token: "tok", apiDomain: "https://www.zohoapis.com" },
      { method: "GET", path: "/crm/v8/Contacts/search", query: { email: "none@example.com" } },
      10,
      options,
    );
    assert.deepEqual(empty, []);
  });
});

describe("node run", () => {
  it("gets, lists, creates, updates, deletes, and searches", async () => {
    mockFetch([{ body: { data: [{ id: "1", Last_Name: "Smith" }] } }]);
    const got = await run({ resource: "lead", operation: "get", id: "1" });
    assert.deepEqual(got, { port: "out", data: { id: "1", Last_Name: "Smith" } });

    mock.restoreAll();
    const listCalls = mockFetch([{ body: { data: [{ id: "1" }], info: { more_records: false } } }]);
    const listed = await run({ resource: "contact", operation: "getAll", fields: "Last_Name" });
    assert.deepEqual(listed, { port: "out", data: [{ id: "1" }] });
    assert.equal(urlOf(listCalls[0]).pathname, "/crm/v8/Contacts");

    mock.restoreAll();
    const createCalls = mockFetch([
      { body: { data: [{ code: "SUCCESS", status: "success", details: { id: "2" } }] } },
    ]);
    const created = await run({
      resource: "account",
      operation: "create",
      record: { Account_Name: "Acme" },
    });
    assert.equal(created.port, "out");
    assert.deepEqual(bodyOf(createCalls[0]), { data: [{ Account_Name: "Acme" }] });

    mock.restoreAll();
    mockFetch([{ body: { data: [{ code: "SUCCESS", status: "success", details: { id: "3" } }] } }]);
    const updated = await run({
      resource: "deal",
      operation: "update",
      id: "3",
      record: { Stage: "Closed Won" },
    });
    assert.equal(updated.port, "out");

    mock.restoreAll();
    const deleteCalls = mockFetch([
      { body: { data: [{ code: "SUCCESS", status: "success", details: { id: "3" } }] } },
    ]);
    await run({ resource: "deal", operation: "delete", ids: "3,4" });
    assert.equal(urlOf(deleteCalls[0]).searchParams.get("ids"), "3,4");

    mock.restoreAll();
    mockFetch([{ status: 204 }]);
    const searched = await run({
      resource: "lead",
      operation: "search",
      searchBy: "email",
      email: "none@example.com",
    });
    assert.deepEqual(searched, { port: "out", data: [] });
  });

  it("reports per-record errors from multi-status responses", async () => {
    mockFetch([
      {
        status: 207,
        body: {
          data: [
            { code: "MANDATORY_NOT_FOUND", status: "error", message: "required field missing" },
          ],
        },
      },
    ]);
    await assert.rejects(
      run({ resource: "lead", operation: "create", record: { Company: "Acme" } }),
      /required field missing/,
    );
  });
});

describe("errors", () => {
  it("formats zoho error details without secrets", () => {
    const err = zohoErrorOf("GET /crm/v8/Leads", 400, {
      code: "INVALID_DATA",
      message: "bad",
      details: { api_name: "Last_Name" },
    });
    assert.match(err.message, /INVALID_DATA/);
    assert.match(err.message, /api_name: Last_Name/);
    assert.doesNotMatch(err.message, /tok/);
  });
});
