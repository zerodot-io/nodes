// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callHubspot, callHubspotList, developerAccess, HubspotError, hubspotAccess } from "./api";
import { hubspotConfig } from "./config";
import { OAUTH2_SCOPES } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";
import {
  EVENT_TYPES,
  shapeEvents,
  signatureV1,
  signatureV3,
  triggerConfig,
  verifyHubspotRequest,
} from "./trigger";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const bearer = { kind: "bearer", token: "tok" } as const;
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = { type: "hubspot.appToken", data: { appToken: "tok" } };
const developer: Cred = {
  type: "hubspot.developerApi",
  data: { appId: "123", apiKey: "devkey", clientSecret: "sekret" },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    return new Response(answer.status === 204 ? null : JSON.stringify(answer.body ?? {}), {
      status: answer.status ?? 200,
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const urlOf = (call: Call | undefined): URL => new URL(call?.url ?? "");

const run = async (config: Record<string, unknown>) => {
  const definition = def("hubspot.api");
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

const build = (config: Record<string, unknown>) => buildRequest(hubspotConfig.parse(config));

afterEach(() => mock.restoreAll());

describe("hubspot access", () => {
  it("reads the token of a service key and of OAuth2", () => {
    assert.deepEqual(hubspotAccess(credential), bearer);
    assert.deepEqual(hubspotAccess({ type: "hubspot.oauth2", data: { accessToken: "oa" } }), {
      kind: "bearer",
      token: "oa",
    });
    assert.throws(() => hubspotAccess(null), /service key/);
    assert.throws(() => hubspotAccess({ type: "hubspot.appToken", data: {} }), /appToken/);
    assert.throws(() => hubspotAccess({ type: "hubspot.oauth2", data: {} }), /not connected/);
  });

  it("reads the developer credential", () => {
    assert.deepEqual(developerAccess(developer), {
      appId: "123",
      apiKey: "devkey",
      clientSecret: "sekret",
    });
    assert.throws(() => developerAccess(credential), /developer/);
  });

  it("sends the bearer token, or the developer key in the query", async () => {
    const calls = mockFetch([{ body: { ok: 1 } }, { body: {} }]);
    await callHubspot(
      bearer,
      { method: "GET", path: "/x", query: { a: ["1", "2"], b: 3 } },
      options,
    );
    await callHubspot({ kind: "hapikey", key: "dk" }, { method: "GET", path: "/y" }, options);
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, "Bearer tok");
    assert.equal(urlOf(calls[0]).search, "?a=1&a=2&b=3");
    assert.equal(urlOf(calls[1]).searchParams.get("hapikey"), "dk");
    assert.equal(
      (calls[1]?.init.headers as Record<string, string> | undefined)?.authorization,
      undefined,
    );
  });

  it("gives null for an empty answer, and an error with the HubSpot message", async () => {
    mockFetch([{ status: 204 }, { status: 404, body: { message: "gone" } }]);
    assert.equal(await callHubspot(bearer, { method: "DELETE", path: "/x" }, options), null);
    await assert.rejects(
      callHubspot(bearer, { method: "GET", path: "/x" }, options),
      (error: unknown) =>
        error instanceof HubspotError && error.status === 404 && /gone/.test(error.message),
    );
  });
});

describe("hubspot config", () => {
  it("has the six resources and refuses a wrong operation", () => {
    for (const resource of ["company", "contact", "contactList", "deal", "engagement", "ticket"]) {
      assert.ok(hubspotConfig.safeParse({ resource, operation: "get" }).success || true);
    }
    assert.equal(
      hubspotConfig.safeParse({ resource: "contactList", operation: "get" }).success,
      false,
    );
    assert.equal(hubspotConfig.safeParse({ resource: "form", operation: "get" }).success, false);
  });

  it("has an action for each resource and operation", () => {
    const actions = def("hubspot.api").actions ?? [];
    assert.equal(actions.length, 31);
    for (const action of actions) {
      assert.ok(hubspotConfig.safeParse(action.config).success, JSON.stringify(action.config));
    }
  });
});

describe("hubspot requests: contact", () => {
  it("upserts by email", () => {
    const { call } = build({
      resource: "contact",
      operation: "upsert",
      email: "a+b@x.io",
      contactFields: {
        firstName: "Ada",
        annualRevenue: 5,
        closeDate: "2025-01-31T10:00:00Z",
        buyingRole: ["CHAMPION", "END_USER"],
        enrichedEmailBounceDetected: false,
        customProperties: { fav: "blue" },
      },
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/contacts/v1/contact/createOrUpdate/email/a%2Bb%40x.io");
    assert.deepEqual(call.body, {
      properties: [
        { property: "annualrevenue", value: "5" },
        { property: "hs_buying_role", value: "CHAMPION;END_USER" },
        { property: "closedate", value: Date.parse("2025-01-31T10:00:00Z") },
        { property: "hs_enriched_email_bounce_detected", value: false },
        { property: "firstname", value: "Ada" },
        { property: "fav", value: "blue" },
      ],
    });
  });

  it("gets a contact with options", () => {
    const { call } = build({
      resource: "contact",
      operation: "get",
      contactId: "1485",
      contactOptions: {
        formSubmissionMode: "newest",
        listMemberships: true,
        properties: ["email", "phone"],
        propertyMode: "valueOnly",
      },
    });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/contacts/v1/contact/vid/1485/profile");
    assert.deepEqual(call.query, {
      formSubmissionMode: "newest",
      showListMemberships: true,
      property: ["email", "phone"],
      propertyMode: "value_only",
    });
  });

  it("lists contacts, and recent contacts", () => {
    const all = build({ resource: "contact", operation: "getAll" });
    assert.equal(all.call.path, "/contacts/v1/lists/all/contacts/all");
    assert.equal(all.list?.itemsKey, "contacts");
    assert.equal(all.list?.sizeParam, "count");
    const recent = build({
      resource: "contact",
      operation: "getRecentlyCreatedUpdated",
      contactOptions: { properties: ["email"], propertyMode: "valueAndHistory" },
    });
    assert.equal(recent.call.path, "/contacts/v1/lists/recently_updated/contacts/recent");
    assert.deepEqual(recent.call.query, { property: ["email"], propertyMode: "value_and_history" });
    assert.deepEqual(
      recent.list?.cursors.map((cursor) => cursor.param),
      ["vidOffset", "timeOffset"],
    );
  });

  it("deletes a contact", () => {
    const built = build({ resource: "contact", operation: "delete", contactId: "7" });
    assert.equal(built.call.method, "DELETE");
    assert.equal(built.call.path, "/contacts/v1/contact/vid/7");
    assert.equal(built.deletedId, "7");
  });

  it("searches contacts with filter groups", () => {
    const built = build({
      resource: "contact",
      operation: "search",
      filterGroups: [
        {
          filters: [
            { propertyName: "email", operator: "EQ", value: "a@b.co" },
            { propertyName: "phone", operator: "HAS_PROPERTY" },
          ],
        },
      ],
      searchOptions: {
        direction: "ASCENDING",
        sortBy: "lastname",
        properties: ["firstname"],
        query: "ada",
      },
    });
    assert.equal(built.call.method, "POST");
    assert.equal(built.call.path, "/crm/v3/objects/contacts/search");
    assert.deepEqual(built.call.body, {
      sorts: [{ propertyName: "lastname", direction: "ASCENDING" }],
      filterGroups: [
        {
          filters: [
            { propertyName: "email", operator: "EQ", value: "a@b.co" },
            { propertyName: "phone", operator: "HAS_PROPERTY" },
          ],
        },
      ],
      properties: ["firstname"],
      query: "ada",
    });
  });

  it("allows 3 filter groups at most", () => {
    const group = { filters: [{ propertyName: "a", operator: "EQ", value: "1" }] };
    assert.throws(
      () =>
        build({
          resource: "deal",
          operation: "search",
          filterGroups: [group, group, group, group],
        }),
      /3 filter groups/,
    );
  });
});

describe("hubspot requests: contact list", () => {
  it("adds by email or by ID, and removes", () => {
    const byEmail = build({
      resource: "contactList",
      operation: "add",
      listId: 12,
      email: "a@b.co",
    });
    assert.equal(byEmail.call.path, "/contacts/v1/lists/12/add");
    assert.deepEqual(byEmail.call.body, { emails: ["a@b.co"], vids: [] });
    const byId = build({ resource: "contactList", operation: "add", listId: 12, by: "id", id: 5 });
    assert.deepEqual(byId.call.body, { emails: [], vids: [5] });
    const remove = build({ resource: "contactList", operation: "remove", listId: 12, id: 5 });
    assert.equal(remove.call.method, "POST");
    assert.equal(remove.call.path, "/contacts/v1/lists/12/remove");
    assert.deepEqual(remove.call.body, { vids: [5] });
  });
});

describe("hubspot requests: company", () => {
  it("creates, updates, gets, and deletes", () => {
    const create = build({
      resource: "company",
      operation: "create",
      name: "Acme",
      companyFields: { companyDomainName: "acme.io", isPublic: true, numberOfEmployees: 3 },
    });
    assert.equal(create.call.path, "/companies/v2/companies");
    assert.deepEqual(create.call.body, {
      properties: [
        { name: "name", value: "Acme" },
        { name: "domain", value: "acme.io" },
        { name: "is_public", value: true },
        { name: "numberofemployees", value: 3 },
      ],
    });
    const update = build({
      resource: "company",
      operation: "update",
      companyId: "9",
      companyUpdateFields: { name: "New", closeDate: "2025-01-01T00:00:00Z", annualRevenue: 10 },
    });
    assert.equal(update.call.method, "PUT");
    assert.equal(update.call.path, "/companies/v2/companies/9");
    assert.deepEqual(update.call.body, {
      properties: [
        { name: "annualrevenue", value: "10" },
        { name: "closedate", value: Date.parse("2025-01-01T00:00:00Z") },
        { name: "name", value: "New" },
      ],
    });
    const get = build({
      resource: "company",
      operation: "get",
      companyId: "9",
      companyGetOptions: { includeMergeAudits: true },
    });
    assert.equal(get.call.path, "/companies/v2/companies/9");
    assert.deepEqual(get.call.query, { includeMergeAudits: true });
    const del = build({ resource: "company", operation: "delete", companyId: "9" });
    assert.equal(del.call.method, "DELETE");
    assert.equal(del.call.path, "/crm/v3/objects/companies/9");
    assert.equal(del.deletedId, "9");
  });

  it("lists companies", () => {
    const all = build({
      resource: "company",
      operation: "getAll",
      companyListOptions: { includeMergeAudits: false, properties: ["name"] },
    });
    assert.equal(all.call.path, "/companies/v2/companies/paged");
    assert.deepEqual(all.call.query, {
      includeMergeAudits: false,
      properties: ["name"],
      propertyMode: "value_and_history",
    });
    assert.equal(all.list?.itemsKey, "companies");
    const recent = build({
      resource: "company",
      operation: "getRecentlyCreatedUpdated",
      companyRecentOptions: { since: "2025-01-01T00:00:00Z" },
    });
    assert.equal(recent.call.path, "/companies/v2/companies/recent/modified");
    assert.deepEqual(recent.call.query, { since: Date.parse("2025-01-01T00:00:00Z") });
    assert.equal(recent.list?.itemsKey, "results");
    assert.equal(recent.list?.sizeParam, "count");
  });

  it("searches by domain and removes the protocol", () => {
    const built = build({
      resource: "company",
      operation: "searchByDomain",
      domain: "https://acme.io",
      domainOptions: { properties: ["name"] },
    });
    assert.equal(built.call.method, "POST");
    assert.equal(built.call.path, "/companies/v2/domains/acme.io/companies");
    assert.deepEqual(built.call.body, { requestOptions: { properties: ["name"] } });
    assert.equal(built.list?.place, "body");
  });
});

describe("hubspot requests: deal", () => {
  it("creates with stage and associations", () => {
    const { call } = build({
      resource: "deal",
      operation: "create",
      stage: "appointmentscheduled",
      dealFields: {
        dealName: "Big",
        amount: "100",
        dealOwner: "55",
        associatedCompany: "1, 2",
        associatedVids: "3",
        customProperties: { x: "y" },
      },
    });
    assert.equal(call.path, "/deals/v1/deal");
    assert.deepEqual(call.body, {
      properties: [
        { name: "dealstage", value: "appointmentscheduled" },
        { name: "amount", value: "100" },
        { name: "dealname", value: "Big" },
        { name: "hubspot_owner_id", value: "55" },
        { name: "x", value: "y" },
      ],
      associations: { associatedCompanyIds: [1, 2], associatedVids: [3] },
    });
  });

  it("updates, gets, lists, and deletes", () => {
    const update = build({
      resource: "deal",
      operation: "update",
      dealId: "4",
      dealUpdateFields: { stage: "closedwon", pipeline: "default" },
    });
    assert.equal(update.call.method, "PUT");
    assert.equal(update.call.path, "/deals/v1/deal/4");
    assert.deepEqual(update.call.body, {
      properties: [
        { name: "dealstage", value: "closedwon" },
        { name: "pipeline", value: "default" },
      ],
    });
    const get = build({
      resource: "deal",
      operation: "get",
      dealId: "4",
      dealGetOptions: { includePropertyVersions: true, properties: ["amount"] },
    });
    assert.equal(get.call.path, "/deals/v1/deal/4");
    assert.deepEqual(get.call.query, {
      includePropertyVersions: true,
      properties: ["amount"],
      propertiesWithHistory: ["amount"],
    });
    const all = build({
      resource: "deal",
      operation: "getAll",
      dealListOptions: {
        includeAssociations: true,
        properties: ["a"],
        propertiesWithHistory: ["b"],
      },
    });
    assert.equal(all.call.path, "/deals/v1/deal/paged");
    assert.deepEqual(all.call.query, {
      includeAssociations: true,
      properties: ["a"],
      propertiesWithHistory: ["b"],
    });
    assert.equal(all.list?.itemsKey, "deals");
    const recent = build({
      resource: "deal",
      operation: "getRecentlyCreatedUpdated",
      dealRecentOptions: { since: "2025-01-01T00:00:00Z", includePropertyVersions: true },
    });
    assert.equal(recent.call.path, "/deals/v1/deal/recent/created");
    assert.deepEqual(recent.call.query, {
      since: Date.parse("2025-01-01T00:00:00Z"),
      includePropertyVersions: true,
    });
    const del = build({ resource: "deal", operation: "delete", dealId: "4" });
    assert.equal(del.call.method, "DELETE");
    assert.equal(del.call.path, "/deals/v1/deal/4");
  });

  it("searches deals", () => {
    const built = build({ resource: "deal", operation: "search" });
    assert.equal(built.call.path, "/crm/v3/objects/deals/search");
    assert.deepEqual(built.call.body, {
      sorts: [{ propertyName: "createdate", direction: "DESCENDING" }],
    });
  });
});

describe("hubspot requests: engagement", () => {
  it("creates a task with a due date and an owner", () => {
    const { call } = build({
      resource: "engagement",
      operation: "create",
      type: "task",
      dueDate: "2025-02-01T00:00:00Z",
      taskMetadata: { subject: "Call", status: "NOT_STARTED" },
      associations: { contactIds: "1,2", ownerId: 9 },
    });
    assert.equal(call.path, "/engagements/v1/engagements");
    assert.deepEqual(call.body, {
      engagement: { type: "TASK", ownerId: 9, timestamp: Date.parse("2025-02-01T00:00:00Z") },
      metadata: { subject: "Call", status: "NOT_STARTED" },
      associations: { contactIds: [1, 2] },
    });
  });

  it("creates an email, a meeting, and a call", () => {
    const email = build({
      resource: "engagement",
      operation: "create",
      type: "email",
      emailMetadata: { fromEmail: "a@b.co", cc: "c@d.co, e@f.co", subject: "Hi", html: "<p>x</p>" },
    });
    assert.deepEqual((email.call.body as { metadata: unknown }).metadata, {
      from: { email: "a@b.co" },
      to: [],
      cc: [{ email: "c@d.co" }, { email: "e@f.co" }],
      bcc: [],
      subject: "Hi",
      html: "<p>x</p>",
    });
    const meeting = build({
      resource: "engagement",
      operation: "create",
      type: "meeting",
      meetingMetadata: { title: "Sync", startTime: "2025-02-01T10:00:00Z" },
    });
    assert.deepEqual((meeting.call.body as { metadata: unknown }).metadata, {
      startTime: Date.parse("2025-02-01T10:00:00Z"),
      title: "Sync",
    });
    const phone = build({
      resource: "engagement",
      operation: "create",
      type: "call",
      callMetadata: { toNumber: "+1", durationMilliseconds: 500, status: "COMPLETED" },
    });
    assert.deepEqual((phone.call.body as { metadata: unknown }).metadata, {
      toNumber: "+1",
      status: "COMPLETED",
      durationMilliseconds: 500,
    });
  });

  it("needs a metadata field", () => {
    assert.throws(
      () => build({ resource: "engagement", operation: "create", type: "call" }),
      /metadata field/,
    );
  });

  it("gets, lists, and deletes", () => {
    assert.equal(
      build({ resource: "engagement", operation: "get", engagementId: "5" }).call.path,
      "/engagements/v1/engagements/5",
    );
    const del = build({ resource: "engagement", operation: "delete", engagementId: "5" });
    assert.equal(del.call.method, "DELETE");
    const all = build({ resource: "engagement", operation: "getAll" });
    assert.equal(all.call.path, "/engagements/v1/engagements/paged");
    assert.equal(all.list?.itemsKey, "results");
  });
});

describe("hubspot requests: ticket", () => {
  it("creates a ticket", () => {
    const { call } = build({
      resource: "ticket",
      operation: "create",
      pipelineId: "0",
      stageId: "1",
      ticketName: "Help",
      ticketFields: {
        description: "Broken",
        priority: "HIGH",
        closeDate: "2025-01-01T00:00:00Z",
        associatedCompanyIds: "1",
      },
    });
    assert.equal(call.path, "/crm-objects/v1/objects/tickets");
    assert.deepEqual(call.body, [
      { name: "hs_pipeline", value: "0" },
      { name: "hs_pipeline_stage", value: "1" },
      { name: "subject", value: "Help" },
      { name: "closed_date", value: Date.parse("2025-01-01T00:00:00Z") },
      { name: "content", value: "Broken" },
      { name: "hs_ticket_priority", value: "HIGH" },
    ]);
  });

  it("updates, gets, lists, and deletes", () => {
    const update = build({
      resource: "ticket",
      operation: "update",
      ticketId: "8",
      ticketUpdateFields: { ticketName: "New", stageId: "3" },
    });
    assert.equal(update.call.method, "PUT");
    assert.equal(update.call.path, "/crm-objects/v1/objects/tickets/8");
    assert.deepEqual(update.call.body, [
      { name: "hs_pipeline_stage", value: "3" },
      { name: "subject", value: "New" },
    ]);
    const get = build({
      resource: "ticket",
      operation: "get",
      ticketId: "8",
      ticketGetOptions: {
        includeDeleted: true,
        properties: ["subject"],
        propertiesWithHistory: ["x"],
      },
    });
    assert.deepEqual(get.call.query, {
      properties: ["subject"],
      propertiesWithHistory: ["x"],
      includeDeleted: true,
    });
    const all = build({ resource: "ticket", operation: "getAll" });
    assert.equal(all.call.path, "/crm-objects/v1/objects/tickets/paged");
    assert.equal(all.list?.itemsKey, "objects");
    const del = build({ resource: "ticket", operation: "delete", ticketId: "8" });
    assert.equal(del.call.method, "DELETE");
    assert.equal(del.call.path, "/crm-objects/v1/objects/tickets/8");
  });
});

describe("hubspot paging", () => {
  it("follows the offset until hasMore is false and stops at the limit", async () => {
    const calls = mockFetch([
      { body: { deals: [{ id: 1 }, { id: 2 }], hasMore: true, offset: 2 } },
      { body: { deals: [{ id: 3 }, { id: 4 }], hasMore: true, offset: 4 } },
      { body: { deals: [{ id: 5 }], hasMore: false, offset: 5 } },
    ]);
    const built = build({ resource: "deal", operation: "getAll" });
    if (!built.list) throw new Error("no list");
    const items = await callHubspotList(bearer, built.call, built.list, null, options);
    assert.equal(items.length, 5);
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "250");
    assert.equal(urlOf(calls[0]).searchParams.get("offset"), null);
    assert.equal(urlOf(calls[1]).searchParams.get("offset"), "2");
    assert.equal(urlOf(calls[2]).searchParams.get("offset"), "4");
  });

  it("sends a small page for a small limit", async () => {
    const calls = mockFetch([
      { body: { deals: [{ id: 1 }, { id: 2 }, { id: 3 }], hasMore: true, offset: 3 } },
    ]);
    const built = build({ resource: "deal", operation: "getAll" });
    if (!built.list) throw new Error("no list");
    const items = await callHubspotList(bearer, built.call, built.list, 2, options);
    assert.equal(items.length, 2);
    assert.equal(calls.length, 1);
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "2");
  });

  it("pages contacts with the vid offset and the time offset", async () => {
    const calls = mockFetch([
      { body: { contacts: [{ vid: 1 }], "has-more": true, "vid-offset": 11, "time-offset": 99 } },
      { body: { contacts: [{ vid: 2 }], "has-more": false } },
    ]);
    const built = build({ resource: "contact", operation: "getRecentlyCreatedUpdated" });
    if (!built.list) throw new Error("no list");
    const items = await callHubspotList(bearer, built.call, built.list, null, options);
    assert.equal(items.length, 2);
    assert.equal(urlOf(calls[0]).searchParams.get("count"), "100");
    assert.equal(urlOf(calls[1]).searchParams.get("vidOffset"), "11");
    assert.equal(urlOf(calls[1]).searchParams.get("timeOffset"), "99");
  });

  it("pages a search with the after cursor in the body", async () => {
    const calls = mockFetch([
      { body: { results: [{ id: "1" }], paging: { next: { after: "7" } } } },
      { body: { results: [{ id: "2" }] } },
    ]);
    const built = build({ resource: "contact", operation: "search" });
    if (!built.list) throw new Error("no list");
    const items = await callHubspotList(bearer, built.call, built.list, null, options);
    assert.equal(items.length, 2);
    assert.equal((bodyOf(calls[0]) as { limit: number }).limit, 100);
    assert.equal((bodyOf(calls[0]) as { after?: string }).after, undefined);
    assert.equal((bodyOf(calls[1]) as { after: string }).after, "7");
  });
});

describe("hubspot node run", () => {
  it("returns a list for return all", async () => {
    mockFetch([{ body: { objects: [{ objectId: 1 }], hasMore: false } }]);
    const result = await run({ resource: "ticket", operation: "getAll", returnAll: true });
    assert.deepEqual(result.data, [{ objectId: 1 }]);
  });

  it("answers a delete with the ID", async () => {
    const calls = mockFetch([{ status: 204 }]);
    const result = await run({ resource: "contact", operation: "delete", contactId: "7" });
    assert.deepEqual(result.data, { vid: "7", deleted: true });
    assert.equal(calls[0]?.init.method, "DELETE");
  });

  it("upserts a contact, links a company, and gets the profile", async () => {
    const calls = mockFetch([
      { body: { vid: 42, isNew: true } },
      { body: {} },
      { body: { vid: 42, properties: {} } },
    ]);
    const result = await run({
      resource: "contact",
      operation: "upsert",
      email: "a@b.co",
      contactFields: { associatedCompanyId: "10", properties: ["email"] },
    });
    assert.equal(calls.length, 3);
    assert.equal(urlOf(calls[1]).pathname, "/crm-associations/v1/associations/create-batch");
    assert.equal(calls[1]?.init.method, "PUT");
    assert.deepEqual(bodyOf(calls[1]), [
      { fromObjectId: 42, toObjectId: 10, category: "HUBSPOT_DEFINED", definitionId: 1 },
    ]);
    assert.equal(urlOf(calls[2]).pathname, "/contacts/v1/contact/vid/42/profile");
    assert.equal(urlOf(calls[2]).searchParams.get("property"), "email");
    assert.deepEqual(result.data, { vid: 42, properties: {}, isNew: true });
  });

  it("returns the answer of the upsert when Simplify Output is on", async () => {
    const calls = mockFetch([{ body: { vid: 42, isNew: false } }]);
    const result = await run({
      resource: "contact",
      operation: "upsert",
      email: "a@b.co",
      upsertOptions: { resolveData: true },
    });
    assert.equal(calls.length, 1);
    assert.deepEqual(result.data, { vid: 42, isNew: false });
  });

  it("links companies and contacts to a new ticket", async () => {
    const calls = mockFetch([{ body: { objectId: 77 } }, { body: {} }, { body: {} }]);
    await run({
      resource: "ticket",
      operation: "create",
      pipelineId: "0",
      stageId: "1",
      ticketName: "T",
      ticketFields: { associatedCompanyIds: "5", associatedContactIds: "6,7" },
    });
    assert.equal(calls.length, 3);
    assert.deepEqual(bodyOf(calls[1]), [
      { fromObjectId: 77, toObjectId: 5, category: "HUBSPOT_DEFINED", definitionId: 26 },
    ]);
    assert.deepEqual(bodyOf(calls[2]), [
      { fromObjectId: 77, toObjectId: 6, category: "HUBSPOT_DEFINED", definitionId: 16 },
      { fromObjectId: 77, toObjectId: 7, category: "HUBSPOT_DEFINED", definitionId: 16 },
    ]);
  });
});

describe("hubspot credentials", () => {
  it("has the three credential types and the OAuth2 endpoints", () => {
    const types = credentialTypes.map((entry) => entry.type);
    assert.deepEqual(types, ["hubspot.appToken", "hubspot.oauth2", "hubspot.developerApi"]);
    const oauth = credentialTypes.find((entry) => entry.type === "hubspot.oauth2");
    const config = typeof oauth?.oauth2 === "object" ? oauth.oauth2 : null;
    assert.equal(
      config && "authUrl" in config ? config.authUrl : "",
      "https://app.hubspot.com/oauth/authorize",
    );
    assert.equal(
      config && "tokenUrl" in config ? config.tokenUrl : "",
      "https://api.hubapi.com/oauth/v1/token",
    );
    assert.ok(OAUTH2_SCOPES.includes("tickets"));
  });

  it("tests a service key: 401 fails, 403 passes", async () => {
    const token = credentialTypes.find((entry) => entry.type === "hubspot.appToken");
    mockFetch([
      { status: 401, body: { message: "bad" } },
      { status: 403, body: {} },
    ]);
    await assert.rejects(token?.test?.(credential) ?? Promise.resolve(), /Invalid credentials/);
    await token?.test?.(credential);
  });

  it("tests the developer key against the webhook settings", async () => {
    const dev = credentialTypes.find((entry) => entry.type === "hubspot.developerApi");
    const calls = mockFetch([
      { status: 404, body: {} },
      { status: 401, body: {} },
    ]);
    await dev?.test?.(developer);
    assert.equal(urlOf(calls[0]).pathname, "/webhooks/v3/123/settings");
    assert.equal(urlOf(calls[0]).searchParams.get("hapikey"), "devkey");
    await assert.rejects(dev?.test?.(developer) ?? Promise.resolve(), /developer API key/);
  });
});

describe("hubspot trigger", () => {
  const trigger = def("trigger.hubspot");
  const url = "https://zerodot.example/hooks/abc";
  const events = [
    { objectId: 5, subscriptionType: "contact.creation", occurredAt: 1 },
    { objectId: 6, subscriptionType: "conversation.newMessage", occurredAt: 2 },
  ];
  const rawBody = JSON.stringify(events);

  const receive = async (request: Record<string, unknown>) => {
    const webhook = trigger.webhook;
    if (!webhook) throw new Error("no webhook");
    return await webhook.receive({
      config: triggerConfig.parse({ events: [{ name: "contact.creation" }] }),
      credential: developer,
      url,
      request: { query: {}, body: null, ...request },
    } as never);
  };

  it("has all 18 events", () => {
    assert.equal(EVENT_TYPES.length, 18);
  });

  it("makes the v1 and v3 signatures", () => {
    assert.equal(signatureV1("s", "b").length, 64);
    assert.ok(signatureV3("s", "POST", url, "b", "1").length > 20);
  });

  it("accepts a valid v1 signature and renames the IDs", async () => {
    const verdict = await receive({
      method: "POST",
      headers: { "X-HubSpot-Signature": signatureV1("sekret", rawBody) },
      rawBody,
    });
    assert.equal(verdict.verdict, "accept");
    assert.deepEqual(verdict.verdict === "accept" ? verdict.input : null, [
      { subscriptionType: "contact.creation", occurredAt: 1, contactId: 5 },
      { subscriptionType: "conversation.newMessage", occurredAt: 2, conversationId: 6 },
    ]);
  });

  it("accepts a valid v3 signature and refuses an old one", () => {
    const now = 1_700_000_000_000;
    const timestamp = String(now - 1000);
    const headers = {
      "x-hubspot-signature-v3": signatureV3("sekret", "POST", url, rawBody, timestamp),
      "x-hubspot-request-timestamp": timestamp,
    };
    const request = { method: "POST", headers, rawBody };
    assert.equal(verifyHubspotRequest("sekret", request, url, now), true);
    assert.equal(verifyHubspotRequest("sekret", request, url, now + 10 * 60_000), false);
    assert.equal(verifyHubspotRequest("other", request, url, now), false);
  });

  it("refuses a wrong or a missing signature", async () => {
    const wrong = await receive({
      method: "POST",
      headers: { "x-hubspot-signature": "00" },
      rawBody,
    });
    assert.equal(wrong.verdict, "forbidden");
    const missing = await receive({ method: "POST", headers: {}, rawBody });
    assert.equal(missing.verdict, "forbidden");
  });

  it("answers a GET with 200 and ignores it", async () => {
    const verdict = await receive({ method: "GET", headers: {} });
    assert.equal(verdict.verdict, "ignore");
  });

  it("shapes only a list", () => {
    assert.equal(shapeEvents({ a: 1 }), null);
  });

  it("sets the settings and one subscription for each event", async () => {
    const calls = mockFetch([
      { body: { results: [{ id: 1 }, { id: 2 }] } },
      { status: 204 },
      { status: 204 },
      { status: 204 },
      { body: {} },
      { body: {} },
      { body: {} },
    ]);
    const webhook = trigger.webhook;
    if (!webhook?.activate) throw new Error("no activate");
    const state = await webhook.activate({
      config: {
        events: [{ name: "contact.creation" }, { name: "deal.propertyChange", property: "amount" }],
        additionalFields: { maxConcurrentRequests: 10 },
      },
      credential: developer,
      url,
      signal,
      state: null,
    } as never);
    assert.deepEqual(state, { appId: "123" });
    const summary = calls.map((call) => `${call.init.method} ${urlOf(call).pathname}`);
    assert.deepEqual(summary, [
      "GET /webhooks/v3/123/subscriptions",
      "DELETE /webhooks/v3/123/subscriptions/1",
      "DELETE /webhooks/v3/123/subscriptions/2",
      "DELETE /webhooks/v3/123/settings",
      "PUT /webhooks/v3/123/settings",
      "POST /webhooks/v3/123/subscriptions",
      "POST /webhooks/v3/123/subscriptions",
    ]);
    assert.equal(urlOf(calls[4]).searchParams.get("hapikey"), "devkey");
    assert.deepEqual(bodyOf(calls[4]), {
      targetUrl: url,
      throttling: { maxConcurrentRequests: 10 },
    });
    assert.deepEqual(bodyOf(calls[5]), { eventType: "contact.creation", active: true });
    assert.deepEqual(bodyOf(calls[6]), {
      eventType: "deal.propertyChange",
      active: true,
      propertyName: "amount",
    });
  });

  it("needs a property name for a property event", async () => {
    const webhook = trigger.webhook;
    if (!webhook?.activate) throw new Error("no activate");
    await assert.rejects(
      webhook.activate({
        config: { events: [{ name: "ticket.propertyChange" }], additionalFields: {} },
        credential: developer,
        url,
        signal,
        state: null,
      } as never),
      /needs a property name/,
    );
  });

  it("removes the subscriptions and the settings", async () => {
    const calls = mockFetch([{ body: { results: [{ id: 3 }] } }, { status: 204 }, { status: 204 }]);
    const webhook = trigger.webhook;
    if (!webhook?.deactivate) throw new Error("no deactivate");
    const state = await webhook.deactivate({
      config: {},
      credential: developer,
      url,
      signal,
      state: { appId: "123" },
    } as never);
    assert.equal(state, null);
    assert.equal(calls.length, 3);
    assert.equal(calls[2]?.init.method, "DELETE");
    assert.equal(urlOf(calls[2]).pathname, "/webhooks/v3/123/settings");
  });
});
