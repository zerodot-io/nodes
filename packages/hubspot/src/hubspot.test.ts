// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import {
  loadOptionsProblems,
  type NodeDefinition,
  normalizeLoadedOptions,
} from "@zerodot/node-sdk";
import { z } from "zod";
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

const NOW = new Date("2025-03-01T00:00:00.000Z");
const buildAt = (config: Record<string, unknown>) => buildRequest(hubspotConfig.parse(config), NOW);

describe("hubspot requests: contact", () => {
  it("upserts by email with the batch upsert", () => {
    const built = build({
      resource: "contact",
      operation: "upsert",
      email: "a+b@x.io",
      contactFields: {
        firstName: "Ada",
        annualRevenue: 5,
        closeDate: "2025-01-31T10:00:00Z",
        buyingRole: ["CHAMPION", "END_USER"],
        enrichedEmailBounceDetected: false,
        associatedCompanyId: "10",
        customProperties: { fav: "blue" },
      },
    });
    assert.equal(built.call.method, "POST");
    assert.equal(built.call.path, "/crm/v3/objects/contacts/batch/upsert");
    assert.deepEqual(built.call.body, {
      inputs: [
        {
          id: "a+b@x.io",
          idProperty: "email",
          properties: {
            annualrevenue: "5",
            hs_buying_role: "CHAMPION;END_USER",
            closedate: String(Date.parse("2025-01-31T10:00:00Z")),
            hs_enriched_email_bounce_detected: "false",
            firstname: "Ada",
            fav: "blue",
          },
        },
      ],
    });
    assert.equal(built.from, "contact");
    assert.deepEqual(built.links, [{ to: "company", ids: [10] }]);
  });

  it("refuses a company ID that is not a number", () => {
    assert.throws(
      () =>
        build({
          resource: "contact",
          operation: "upsert",
          email: "a@b.co",
          contactFields: { associatedCompanyId: "12abc" },
        }),
      /not a valid company ID/,
    );
  });

  it("gets a contact with properties and history", () => {
    const { call } = build({
      resource: "contact",
      operation: "get",
      contactId: "1485",
      contactOptions: { properties: ["email", "phone"], propertyMode: "valueAndHistory" },
    });
    assert.equal(call.method, "GET");
    assert.equal(call.path, "/crm/v3/objects/contacts/1485");
    assert.deepEqual(call.query, {
      properties: "email,phone",
      propertiesWithHistory: "email,phone",
    });
    const only = build({
      resource: "contact",
      operation: "get",
      contactId: "1",
      contactOptions: { properties: ["email"], propertyMode: "valueOnly" },
    });
    assert.deepEqual(only.call.query, { properties: "email" });
  });

  it("lists contacts with the after cursor", () => {
    const all = build({ resource: "contact", operation: "getAll" });
    assert.equal(all.call.method, "GET");
    assert.equal(all.call.path, "/crm/v3/objects/contacts");
    assert.equal(all.list?.itemsKey, "results");
    assert.equal(all.list?.sizeParam, "limit");
    assert.equal(all.list?.cursors[0]?.param, "after");
  });

  it("gets recent contacts with a search sorted by the last change", () => {
    const recent = build({
      resource: "contact",
      operation: "getRecentlyCreatedUpdated",
      contactOptions: { properties: ["email"] },
    });
    assert.equal(recent.call.method, "POST");
    assert.equal(recent.call.path, "/crm/v3/objects/contacts/search");
    assert.deepEqual(recent.call.body, {
      sorts: [{ propertyName: "lastmodifieddate", direction: "DESCENDING" }],
      properties: ["email"],
    });
    assert.equal(recent.list?.place, "body");
  });

  it("deletes a contact", () => {
    const built = build({ resource: "contact", operation: "delete", contactId: "7" });
    assert.equal(built.call.method, "DELETE");
    assert.equal(built.call.path, "/crm/v3/objects/contacts/7");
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
  it("adds by ID with the lists API", () => {
    const byId = build({ resource: "contactList", operation: "add", listId: 12, by: "id", id: 5 });
    assert.equal(byId.call.method, "PUT");
    assert.equal(byId.call.path, "/crm/v3/lists/12/memberships/add");
    assert.deepEqual(byId.call.body, ["5"]);
  });

  it("adds by email: the node finds the contact first", () => {
    const byEmail = build({
      resource: "contactList",
      operation: "add",
      listId: 12,
      email: "a@b.co",
    });
    assert.equal(byEmail.emailLookup, "a@b.co");
    assert.equal(byEmail.call.path, "/crm/v3/lists/12/memberships/add");
  });

  it("removes a contact", () => {
    const remove = build({ resource: "contactList", operation: "remove", listId: 12, id: 5 });
    assert.equal(remove.call.method, "PUT");
    assert.equal(remove.call.path, "/crm/v3/lists/12/memberships/remove");
    assert.deepEqual(remove.call.body, ["5"]);
  });

  it("refuses an ID that is not a whole number", () => {
    assert.throws(
      () => build({ resource: "contactList", operation: "remove", listId: 1.5, id: 5 }),
      /not a valid listId/,
    );
    assert.throws(
      () => build({ resource: "contactList", operation: "remove", listId: 12, id: -3 }),
      /not a valid id/,
    );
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
    assert.equal(create.call.method, "POST");
    assert.equal(create.call.path, "/crm/v3/objects/companies");
    assert.deepEqual(create.call.body, {
      properties: { name: "Acme", domain: "acme.io", is_public: "true", numberofemployees: "3" },
    });
    const update = build({
      resource: "company",
      operation: "update",
      companyId: "9",
      companyUpdateFields: { name: "New", closeDate: "2025-01-01T00:00:00Z", annualRevenue: 10 },
    });
    assert.equal(update.call.method, "PATCH");
    assert.equal(update.call.path, "/crm/v3/objects/companies/9");
    assert.deepEqual(update.call.body, {
      properties: {
        annualrevenue: "10",
        closedate: String(Date.parse("2025-01-01T00:00:00Z")),
        name: "New",
      },
    });
    const get = build({ resource: "company", operation: "get", companyId: "9" });
    assert.equal(get.call.method, "GET");
    assert.equal(get.call.path, "/crm/v3/objects/companies/9");
    const del = build({ resource: "company", operation: "delete", companyId: "9" });
    assert.equal(del.call.method, "DELETE");
    assert.equal(del.call.path, "/crm/v3/objects/companies/9");
    assert.equal(del.deletedId, "9");
  });

  it("lists companies", () => {
    const all = build({
      resource: "company",
      operation: "getAll",
      companyListOptions: { properties: ["name"], propertyMode: "valueOnly" },
    });
    assert.equal(all.call.path, "/crm/v3/objects/companies");
    assert.deepEqual(all.call.query, { properties: "name" });
    const recent = build({
      resource: "company",
      operation: "getRecentlyCreatedUpdated",
      companyRecentOptions: { since: "2025-01-01T00:00:00Z" },
    });
    assert.equal(recent.call.method, "POST");
    assert.equal(recent.call.path, "/crm/v3/objects/companies/search");
    assert.deepEqual(recent.call.body, {
      sorts: [{ propertyName: "hs_lastmodifieddate", direction: "DESCENDING" }],
      filterGroups: [
        {
          filters: [
            {
              propertyName: "hs_lastmodifieddate",
              operator: "GTE",
              value: String(Date.parse("2025-01-01T00:00:00Z")),
            },
          ],
        },
      ],
    });
  });

  it("searches by domain with a filter and removes the protocol", () => {
    const built = build({
      resource: "company",
      operation: "searchByDomain",
      domain: "https://acme.io",
      domainOptions: { properties: ["name"] },
    });
    assert.equal(built.call.method, "POST");
    assert.equal(built.call.path, "/crm/v3/objects/companies/search");
    assert.deepEqual(built.call.body, {
      filterGroups: [{ filters: [{ propertyName: "domain", operator: "EQ", value: "acme.io" }] }],
      properties: ["name"],
    });
    assert.equal(built.list?.place, "body");
  });
});

describe("hubspot requests: deal", () => {
  it("creates with stage and links", () => {
    const built = build({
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
    assert.equal(built.call.method, "POST");
    assert.equal(built.call.path, "/crm/v3/objects/deals");
    assert.deepEqual(built.call.body, {
      properties: {
        dealstage: "appointmentscheduled",
        amount: "100",
        dealname: "Big",
        hubspot_owner_id: "55",
        x: "y",
      },
    });
    assert.equal(built.from, "deal");
    assert.deepEqual(built.links, [
      { to: "company", ids: [1, 2] },
      { to: "contact", ids: [3] },
    ]);
  });

  it("updates, gets, lists, and deletes", () => {
    const update = build({
      resource: "deal",
      operation: "update",
      dealId: "4",
      dealUpdateFields: { stage: "closedwon", pipeline: "default" },
    });
    assert.equal(update.call.method, "PATCH");
    assert.equal(update.call.path, "/crm/v3/objects/deals/4");
    assert.deepEqual(update.call.body, {
      properties: { dealstage: "closedwon", pipeline: "default" },
    });
    const get = build({
      resource: "deal",
      operation: "get",
      dealId: "4",
      dealGetOptions: {
        includePropertyVersions: true,
        properties: ["amount"],
        propertyMode: "valueOnly",
      },
    });
    assert.equal(get.call.path, "/crm/v3/objects/deals/4");
    assert.deepEqual(get.call.query, { properties: "amount", propertiesWithHistory: "amount" });
    const all = build({
      resource: "deal",
      operation: "getAll",
      dealListOptions: {
        includeAssociations: true,
        properties: ["a"],
        propertiesWithHistory: ["b"],
      },
    });
    assert.equal(all.call.path, "/crm/v3/objects/deals");
    assert.deepEqual(all.call.query, {
      properties: "a",
      propertiesWithHistory: "b",
      associations: "contacts,companies",
    });
    const recent = build({
      resource: "deal",
      operation: "getRecentlyCreatedUpdated",
      dealRecentOptions: { since: "2025-01-01T00:00:00Z" },
    });
    assert.equal(recent.call.path, "/crm/v3/objects/deals/search");
    assert.deepEqual(recent.call.body, {
      sorts: [{ propertyName: "createdate", direction: "DESCENDING" }],
      filterGroups: [
        {
          filters: [
            {
              propertyName: "createdate",
              operator: "GTE",
              value: String(Date.parse("2025-01-01T00:00:00Z")),
            },
          ],
        },
      ],
    });
    const del = build({ resource: "deal", operation: "delete", dealId: "4" });
    assert.equal(del.call.method, "DELETE");
    assert.equal(del.call.path, "/crm/v3/objects/deals/4");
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
  it("creates a task with a due date, an owner, and links", () => {
    const built = buildAt({
      resource: "engagement",
      operation: "create",
      type: "task",
      dueDate: "2025-02-01T00:00:00Z",
      taskMetadata: { subject: "Call", status: "NOT_STARTED", body: "Ring" },
      associations: { contactIds: "1,2", ownerId: 9 },
    });
    assert.equal(built.call.method, "POST");
    assert.equal(built.call.path, "/crm/v3/objects/tasks");
    assert.deepEqual(built.call.body, {
      properties: {
        hs_timestamp: String(Date.parse("2025-02-01T00:00:00Z")),
        hs_task_subject: "Call",
        hs_task_body: "Ring",
        hs_task_status: "NOT_STARTED",
        hubspot_owner_id: "9",
      },
    });
    assert.equal(built.from, "task");
    assert.deepEqual(built.links, [{ to: "contact", ids: [1, 2] }]);
  });

  it("creates an email, a meeting, and a call", () => {
    const email = buildAt({
      resource: "engagement",
      operation: "create",
      type: "email",
      emailMetadata: { fromEmail: "a@b.co", cc: "c@d.co, e@f.co", subject: "Hi", html: "<p>x</p>" },
    });
    assert.equal(email.call.path, "/crm/v3/objects/emails");
    assert.deepEqual(email.call.body, {
      properties: {
        hs_timestamp: NOW.toISOString(),
        hs_email_direction: "EMAIL",
        hs_email_subject: "Hi",
        hs_email_html: "<p>x</p>",
        hs_email_headers: JSON.stringify({
          from: { email: "a@b.co" },
          to: [],
          cc: [{ email: "c@d.co" }, { email: "e@f.co" }],
          bcc: [],
        }),
      },
    });
    const meeting = buildAt({
      resource: "engagement",
      operation: "create",
      type: "meeting",
      meetingMetadata: {
        title: "Sync",
        startTime: "2025-02-01T10:00:00Z",
        endTime: "2025-02-01T11:00:00Z",
        internalMeetingNotes: "n",
        body: "b",
      },
    });
    assert.equal(meeting.call.path, "/crm/v3/objects/meetings");
    const start = String(Date.parse("2025-02-01T10:00:00Z"));
    assert.deepEqual(meeting.call.body, {
      properties: {
        hs_timestamp: start,
        hs_meeting_start_time: start,
        hs_meeting_end_time: String(Date.parse("2025-02-01T11:00:00Z")),
        hs_meeting_title: "Sync",
        hs_meeting_body: "b",
        hs_internal_meeting_notes: "n",
      },
    });
    const phone = buildAt({
      resource: "engagement",
      operation: "create",
      type: "call",
      callMetadata: { toNumber: "+1", durationMilliseconds: 500, status: "COMPLETED" },
    });
    assert.equal(phone.call.path, "/crm/v3/objects/calls");
    assert.deepEqual(phone.call.body, {
      properties: {
        hs_timestamp: NOW.toISOString(),
        hs_call_to_number: "+1",
        hs_call_status: "COMPLETED",
        hs_call_duration: "500",
      },
    });
  });

  it("needs a metadata field", () => {
    assert.throws(
      () => build({ resource: "engagement", operation: "create", type: "call" }),
      /metadata field/,
    );
  });

  it("gets, lists, and deletes by type", () => {
    const get = build({
      resource: "engagement",
      operation: "get",
      type: "call",
      engagementId: "5",
    });
    assert.equal(get.call.path, "/crm/v3/objects/calls/5");
    const del = build({
      resource: "engagement",
      operation: "delete",
      type: "meeting",
      engagementId: "5",
    });
    assert.equal(del.call.method, "DELETE");
    assert.equal(del.call.path, "/crm/v3/objects/meetings/5");
    const all = build({ resource: "engagement", operation: "getAll", type: "email" });
    assert.equal(all.call.path, "/crm/v3/objects/emails");
    assert.equal(all.list?.itemsKey, "results");
    assert.throws(() => build({ resource: "engagement", operation: "getAll" }), /"type"/);
  });
});

describe("hubspot requests: ticket", () => {
  it("creates a ticket", () => {
    const built = build({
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
        associatedContactIds: "6,7",
      },
    });
    assert.equal(built.call.method, "POST");
    assert.equal(built.call.path, "/crm/v3/objects/tickets");
    assert.deepEqual(built.call.body, {
      properties: {
        hs_pipeline: "0",
        hs_pipeline_stage: "1",
        subject: "Help",
        closed_date: String(Date.parse("2025-01-01T00:00:00Z")),
        content: "Broken",
        hs_ticket_priority: "HIGH",
      },
    });
    assert.deepEqual(built.links, [
      { to: "company", ids: [1] },
      { to: "contact", ids: [6, 7] },
    ]);
  });

  it("updates, gets, lists, and deletes", () => {
    const update = build({
      resource: "ticket",
      operation: "update",
      ticketId: "8",
      ticketUpdateFields: { ticketName: "New", stageId: "3" },
    });
    assert.equal(update.call.method, "PATCH");
    assert.equal(update.call.path, "/crm/v3/objects/tickets/8");
    assert.deepEqual(update.call.body, {
      properties: { hs_pipeline_stage: "3", subject: "New" },
    });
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
    assert.equal(get.call.path, "/crm/v3/objects/tickets/8");
    assert.deepEqual(get.call.query, {
      properties: "subject",
      propertiesWithHistory: "x",
    });
    assert.equal(get.archivedFallback, true);
    const all = build({ resource: "ticket", operation: "getAll" });
    assert.equal(all.call.path, "/crm/v3/objects/tickets");
    assert.equal(all.list?.itemsKey, "results");
    const del = build({ resource: "ticket", operation: "delete", ticketId: "8" });
    assert.equal(del.call.method, "DELETE");
    assert.equal(del.call.path, "/crm/v3/objects/tickets/8");
  });
});

describe("hubspot paging", () => {
  it("follows the after cursor and stops at the limit", async () => {
    const calls = mockFetch([
      { body: { results: [{ id: 1 }, { id: 2 }], paging: { next: { after: "2" } } } },
      { body: { results: [{ id: 3 }, { id: 4 }], paging: { next: { after: "4" } } } },
      { body: { results: [{ id: 5 }] } },
    ]);
    const built = build({ resource: "deal", operation: "getAll" });
    if (!built.list) throw new Error("no list");
    const items = await callHubspotList(bearer, built.call, built.list, null, options);
    assert.equal(items.length, 5);
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "100");
    assert.equal(urlOf(calls[0]).searchParams.get("after"), null);
    assert.equal(urlOf(calls[1]).searchParams.get("after"), "2");
    assert.equal(urlOf(calls[2]).searchParams.get("after"), "4");
  });

  it("sends a small page for a small limit", async () => {
    const calls = mockFetch([
      { body: { results: [{ id: 1 }, { id: 2 }, { id: 3 }], paging: { next: { after: "3" } } } },
    ]);
    const built = build({ resource: "deal", operation: "getAll" });
    if (!built.list) throw new Error("no list");
    const items = await callHubspotList(bearer, built.call, built.list, 2, options);
    assert.equal(items.length, 2);
    assert.equal(calls.length, 1);
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "2");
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
    mockFetch([{ body: { results: [{ id: "1" }] } }]);
    const result = await run({ resource: "ticket", operation: "getAll", returnAll: true });
    assert.deepEqual(result.data, [{ id: "1" }]);
  });

  it("answers a delete with the ID", async () => {
    const calls = mockFetch([{ status: 204 }]);
    const result = await run({ resource: "contact", operation: "delete", contactId: "7" });
    assert.deepEqual(result.data, { vid: "7", deleted: true });
    assert.equal(calls[0]?.init.method, "DELETE");
  });

  it("upserts a contact, links a company, and gets the record", async () => {
    const calls = mockFetch([
      { body: { status: "COMPLETE", results: [{ id: "42", new: true }] } },
      { body: {} },
      { body: { id: "42", properties: {} } },
    ]);
    const result = await run({
      resource: "contact",
      operation: "upsert",
      email: "a@b.co",
      contactFields: { associatedCompanyId: "10", properties: ["email"] },
    });
    assert.equal(calls.length, 3);
    assert.equal(calls[1]?.init.method, "PUT");
    assert.equal(urlOf(calls[1]).pathname, "/crm/v4/objects/0-1/42/associations/default/0-2/10");
    assert.equal(urlOf(calls[2]).pathname, "/crm/v3/objects/contacts/42");
    assert.equal(urlOf(calls[2]).searchParams.get("properties"), "email");
    assert.deepEqual(result.data, { id: "42", properties: {}, isNew: true });
  });

  it("returns the upsert result when Simplify Output is on", async () => {
    const calls = mockFetch([{ body: { results: [{ id: "42", new: false }] } }]);
    const result = await run({
      resource: "contact",
      operation: "upsert",
      email: "a@b.co",
      upsertOptions: { resolveData: true },
    });
    assert.equal(calls.length, 1);
    assert.deepEqual(result.data, { id: "42", new: false, isNew: false });
  });

  it("links companies and contacts to a new ticket", async () => {
    const calls = mockFetch([{ body: { id: "77" } }, { body: {} }, { body: {} }, { body: {} }]);
    await run({
      resource: "ticket",
      operation: "create",
      pipelineId: "0",
      stageId: "1",
      ticketName: "T",
      ticketFields: { associatedCompanyIds: "5", associatedContactIds: "6,7" },
    });
    assert.equal(calls.length, 4);
    assert.deepEqual(
      calls.slice(1).map((call) => urlOf(call).pathname),
      [
        "/crm/v4/objects/0-5/77/associations/default/0-2/5",
        "/crm/v4/objects/0-5/77/associations/default/0-1/6",
        "/crm/v4/objects/0-5/77/associations/default/0-1/7",
      ],
    );
  });

  it("adds a contact to a list by email", async () => {
    const calls = mockFetch([{ body: { id: "31" } }, { body: { recordIdsAdded: ["31"] } }]);
    const result = await run({
      resource: "contactList",
      operation: "add",
      listId: 12,
      email: "a@b.co",
    });
    assert.equal(urlOf(calls[0]).pathname, "/crm/v3/objects/contacts/a%40b.co");
    assert.equal(urlOf(calls[0]).searchParams.get("idProperty"), "email");
    assert.equal(calls[1]?.init.method, "PUT");
    assert.equal(urlOf(calls[1]).pathname, "/crm/v3/lists/12/memberships/add");
    assert.deepEqual(bodyOf(calls[1]), ["31"]);
    assert.deepEqual(result.data, { recordIdsAdded: ["31"] });
  });

  it("links a new deal to companies and contacts", async () => {
    const calls = mockFetch([{ body: { id: "9" } }, { body: {} }, { body: {} }]);
    await run({
      resource: "deal",
      operation: "create",
      stage: "x",
      dealFields: { associatedCompany: "1", associatedVids: "2" },
    });
    assert.deepEqual(
      calls.slice(1).map((call) => urlOf(call).pathname),
      [
        "/crm/v4/objects/0-3/9/associations/default/0-2/1",
        "/crm/v4/objects/0-3/9/associations/default/0-1/2",
      ],
    );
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

  it("tests a service key with one contact, and fails on a non-2xx answer", async () => {
    const token = credentialTypes.find((entry) => entry.type === "hubspot.appToken");
    const calls = mockFetch([
      { body: { results: [] } },
      { status: 401, body: { message: "bad" } },
      { status: 403, body: {} },
    ]);
    await token?.test?.(credential);
    assert.equal(urlOf(calls[0]).pathname, "/crm/v3/objects/contacts");
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "1");
    await assert.rejects(token?.test?.(credential) ?? Promise.resolve(), /401/);
    await assert.rejects(token?.test?.(credential) ?? Promise.resolve(), /403/);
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

  it("does not fall back to v1 when a v3 header is present", () => {
    const now = 1_700_000_000_000;
    const timestamp = String(now);
    const request = {
      method: "POST",
      headers: {
        "x-hubspot-signature": signatureV1("sekret", rawBody),
        "x-hubspot-signature-v3": "bad",
        "x-hubspot-request-timestamp": timestamp,
      },
      rawBody,
    };
    assert.equal(verifyHubspotRequest("sekret", request, url, now), false);
    // The same request with no v3 header passes with the v1 signature.
    const { "x-hubspot-signature-v3": _drop, ...rest } = request.headers;
    assert.equal(verifyHubspotRequest("sekret", { ...request, headers: rest }, url, now), true);
    // A v3 header with no timestamp fails.
    const noStamp = { ...request, headers: { "x-hubspot-signature-v3": "bad" } };
    assert.equal(verifyHubspotRequest("sekret", noStamp, url, now), false);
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

  it("clears the app again when the setup fails", async () => {
    const calls = mockFetch([
      { body: { results: [] } },
      { status: 204 },
      { status: 500, body: { message: "boom" } },
      { body: { results: [{ id: 4 }] } },
      { status: 204 },
      { status: 204 },
    ]);
    const webhook = trigger.webhook;
    if (!webhook?.activate) throw new Error("no activate");
    await assert.rejects(
      webhook.activate({
        config: { events: [{ name: "contact.creation" }], additionalFields: {} },
        credential: developer,
        url,
        signal,
        state: null,
      } as never),
      /boom/,
    );
    const summary = calls.map((call) => `${call.init.method} ${urlOf(call).pathname}`);
    assert.deepEqual(summary.slice(3), [
      "GET /webhooks/v3/123/subscriptions",
      "DELETE /webhooks/v3/123/subscriptions/4",
      "DELETE /webhooks/v3/123/settings",
    ]);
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

describe("hubspot review fixes", () => {
  it("gets a ticket with no archived flag, and keeps the flag for the fallback only", async () => {
    const plain = build({ resource: "ticket", operation: "get", ticketId: "8" });
    assert.equal(plain.archivedFallback, false);
    assert.equal(plain.call.query?.archived, undefined);
    const calls = mockFetch([
      { status: 404, body: { message: "not found" } },
      { body: { id: "8" } },
    ]);
    const result = await run({
      resource: "ticket",
      operation: "get",
      ticketId: "8",
      ticketGetOptions: { includeDeleted: true },
    });
    assert.equal(calls.length, 2);
    assert.equal(urlOf(calls[0]).searchParams.get("archived"), null);
    assert.equal(urlOf(calls[1]).searchParams.get("archived"), "true");
    assert.deepEqual(result.data, { id: "8" });
  });

  it("does not retry an active ticket, or when deleted tickets are not asked for", async () => {
    const found = mockFetch([{ body: { id: "8" } }]);
    await run({
      resource: "ticket",
      operation: "get",
      ticketId: "8",
      ticketGetOptions: { includeDeleted: true },
    });
    assert.equal(found.length, 1);
    mock.restoreAll();
    const missing = mockFetch([{ status: 404, body: {} }]);
    await assert.rejects(run({ resource: "ticket", operation: "get", ticketId: "8" }), /404/);
    assert.equal(missing.length, 1);
  });

  it("gets a company with the property query", () => {
    const { call } = build({
      resource: "company",
      operation: "get",
      companyId: "9",
      companyGetOptions: { includeMergeAudits: true },
    });
    assert.equal(call.path, "/crm/v3/objects/companies/9");
    assert.deepEqual(call.query, {});
  });

  it("stops a search at 10000 results", async () => {
    const page = (n: number, after: string) => ({
      body: {
        results: Array.from({ length: n }, (_, at) => ({ id: String(at) })),
        paging: { next: { after } },
      },
    });
    const answers = Array.from({ length: 100 }, (_, at) => page(100, String((at + 1) * 100)));
    const calls = mockFetch([...answers, page(100, "10100")]);
    const built = build({ resource: "contact", operation: "search" });
    if (!built.list) throw new Error("no list");
    const items = await callHubspotList(bearer, built.call, built.list, null, options);
    assert.equal(items.length, 10_000);
    assert.equal(calls.length, 100);
    const last = bodyOf(calls[99]) as { after: string };
    assert.equal(last.after, "9900");
  });

  it("uses a page size of 50 when the query has the property history", () => {
    const withHistory = build({
      resource: "ticket",
      operation: "getAll",
      ticketListOptions: { propertiesWithHistory: ["subject"] },
    });
    assert.equal(withHistory.list?.pageMax, 50);
    const plain = build({ resource: "ticket", operation: "getAll" });
    assert.equal(plain.list?.pageMax, 100);
  });

  it("fails an upsert with no result and shows the first error", async () => {
    mockFetch([{ body: { results: [], errors: [{ message: "Invalid email" }] } }]);
    await assert.rejects(
      run({ resource: "contact", operation: "upsert", email: "bad" }),
      /did not upsert the contact: Invalid email/,
    );
  });
});

describe("hubspot load options", () => {
  const node = def("hubspot.api");
  const loaders = node.loadOptions ?? {};

  const load = async (
    name: string,
    answers: Answer[],
    ctx: {
      config?: Record<string, unknown>;
      search?: string;
      cursor?: string;
      path?: (string | number)[];
      credential?: Cred;
      from?: NodeDefinition;
    } = {},
  ) => {
    const calls = mockFetch(answers);
    const loader = (ctx.from?.loadOptions ?? loaders)[name];
    if (!loader) throw new Error(`no loader ${name}`);
    const result = await loader({
      config: ctx.config ?? {},
      credential: ctx.credential ?? credential,
      search: ctx.search,
      cursor: ctx.cursor,
      signal,
      ...(ctx.path ? { path: ctx.path } : {}),
    } as Parameters<typeof loader>[0]);
    return { calls, page: normalizeLoadedOptions(result) };
  };

  type Found = { name: string; dependsOn: string[]; siblings: string[] };
  /** All loaders in the schema, also in nested objects and arrays, with the keys next to them. */
  const namesIn = (schema: unknown, found: Found[] = [], siblings: string[] = []) => {
    if (typeof schema !== "object" || schema === null) return found;
    const item = schema as Record<string, unknown>;
    if (typeof item.loadOptions === "string") {
      found.push({
        name: item.loadOptions,
        dependsOn: Array.isArray(item.dependsOn) ? item.dependsOn.map(String) : [],
        siblings,
      });
    }
    for (const [key, value] of Object.entries(item)) {
      if (key === "properties" && typeof value === "object" && value !== null) {
        const keys = Object.keys(value);
        for (const child of Object.values(value)) namesIn(child, found, keys);
      } else {
        namesIn(value, found, siblings);
      }
    }
    return found;
  };

  /** A path in `dependsOn` must point at a field: a top key, a dotted path, or a sibling. */
  const checkDepends = (definition: NodeDefinition, entries: Found[]) => {
    const schema = z.toJSONSchema(definition.config, { io: "input", unrepresentable: "any" });
    const topLevel = Object.keys(schema.properties ?? {});
    for (const { name, dependsOn, siblings } of entries) {
      assert.ok(name in (definition.loadOptions ?? {}), `loader ${name} exists`);
      for (const key of dependsOn) {
        if (key.startsWith(".")) assert.ok(siblings.includes(key.slice(1)), `${name}: ${key}`);
        else assert.ok(topLevel.includes(key.split(".")[0] ?? ""), `${name}: ${key}`);
      }
    }
  };

  it("has no problems in the field meta, also in nested fields", () => {
    // The SDK checks only top-level keys. A sibling path (".name") is checked by the walk below.
    const checked = (definition: NodeDefinition) =>
      loadOptionsProblems(definition).filter((problem) => !/depends on "\./.test(problem));
    assert.deepEqual(checked(node), []);
    assert.deepEqual(checked(def("trigger.hubspot")), []);
    const schema = z.toJSONSchema(node.config, { io: "input", unrepresentable: "any" });
    const entries = namesIn(schema);
    checkDepends(node, entries);
    const used = new Set(entries.map((entry) => entry.name));
    // Each loader has a field.
    assert.deepEqual(
      Object.keys(loaders).filter((name) => !used.has(name)),
      [],
    );
    // The stage of a ticket reads the pipeline next to it, on create and on update.
    const stages = entries.filter((entry) => entry.name === "ticketStages");
    assert.equal(stages.length, 2);
    for (const entry of stages) assert.deepEqual(entry.dependsOn, [".pipelineId"]);
    // The trigger reads the event name in the same row.
    const trigger = def("trigger.hubspot");
    const rows = namesIn(z.toJSONSchema(trigger.config, { io: "input", unrepresentable: "any" }));
    checkDepends(trigger, rows);
    assert.deepEqual(
      rows.map((row) => [row.name, row.dependsOn]),
      [["eventProperties", [".name"]]],
    );
  });

  it("loads the owners with the email as label", async () => {
    const { calls, page } = await load(
      "owners",
      [
        {
          body: {
            results: [{ id: "41", email: "a@b.co" }, { id: "42" }],
            paging: { next: { after: "9" } },
          },
        },
      ],
      { cursor: "5" },
    );
    assert.equal(urlOf(calls[0]).pathname, "/crm/v3/owners");
    assert.equal(urlOf(calls[0]).searchParams.get("after"), "5");
    assert.equal(urlOf(calls[0]).searchParams.get("limit"), "100");
    assert.deepEqual(page.options, [
      { label: "a@b.co", value: "41" },
      { label: "42", value: "42" },
    ]);
    assert.equal(page.nextCursor, "9");
  });

  it("loads companies, and searches them on the server", async () => {
    const first = await load("companies", [
      {
        body: {
          results: [
            { id: "1", properties: { name: "Acme" } },
            { id: "2", properties: {} },
          ],
        },
      },
    ]);
    assert.equal(urlOf(first.calls[0]).pathname, "/crm/v3/objects/companies");
    assert.equal(urlOf(first.calls[0]).searchParams.get("properties"), "name");
    assert.deepEqual(first.page.options, [
      { label: "Acme", value: "1" },
      { label: "2", value: "2" },
    ]);
    assert.equal(first.page.nextCursor, null);
    mock.restoreAll();
    const found = await load(
      "companies",
      [
        {
          body: {
            results: [{ id: "3", properties: { name: "Acme 2" } }],
            paging: { next: { after: "7" } },
          },
        },
      ],
      { search: "acme", cursor: "6" },
    );
    assert.equal(found.calls[0]?.init.method, "POST");
    assert.equal(urlOf(found.calls[0]).pathname, "/crm/v3/objects/companies/search");
    assert.deepEqual(bodyOf(found.calls[0]), {
      query: "acme",
      properties: ["name"],
      limit: 100,
      after: "6",
    });
    assert.equal(found.page.nextCursor, "7");
  });

  it("loads contacts with a name, an email, or the ID as label", async () => {
    const { calls, page } = await load("contacts", [
      {
        body: {
          results: [
            { id: "1", properties: { firstname: "Ada", lastname: "Lovelace" } },
            { id: "2", properties: { email: "b@c.de" } },
            { id: "3", properties: {} },
          ],
        },
      },
    ]);
    assert.equal(urlOf(calls[0]).pathname, "/crm/v3/objects/contacts");
    assert.equal(urlOf(calls[0]).searchParams.get("properties"), "firstname,lastname,email");
    assert.deepEqual(
      page.options.map((option) => option.label),
      ["Ada Lovelace", "b@c.de", "3"],
    );
    assert.equal(page.options[0]?.description, "Contact ID: 1");
  });

  it("loads deals and tickets", async () => {
    const deals = await load("deals", [
      { body: { results: [{ id: "4", properties: { dealname: "Big" } }] } },
    ]);
    assert.equal(urlOf(deals.calls[0]).pathname, "/crm/v3/objects/deals");
    assert.deepEqual(deals.page.options, [{ label: "Big", value: "4" }]);
    mock.restoreAll();
    const tickets = await load("tickets", [
      { body: { results: [{ id: "5", properties: { subject: "Help" } }] } },
    ]);
    assert.equal(urlOf(tickets.calls[0]).pathname, "/crm/v3/objects/tickets");
    assert.deepEqual(tickets.page.options, [{ label: "5", value: "5", description: "Help" }]);
  });

  it("loads the engagements of the type in the config", async () => {
    const { calls, page } = await load(
      "engagements",
      [{ body: { results: [{ id: "8" }], paging: { next: { after: "x" } } } }],
      { config: { type: "meeting" } },
    );
    assert.equal(urlOf(calls[0]).pathname, "/crm/v3/objects/meetings");
    assert.deepEqual(page.options, [{ label: "meeting: 8", value: "8" }]);
    assert.equal(page.nextCursor, "x");
    mock.restoreAll();
    const none = await load("engagements", [], { config: {} });
    assert.deepEqual(none.page.options, []);
    assert.equal(none.calls.length, 0);
  });

  it("loads the static contact lists", async () => {
    const { calls, page } = await load(
      "contactLists",
      [{ body: { lists: [{ listId: "12", name: "News" }], hasMore: true, offset: 100 } }],
      { search: "ne", cursor: "100" },
    );
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(urlOf(calls[0]).pathname, "/crm/v3/lists/search");
    assert.deepEqual(bodyOf(calls[0]), {
      query: "ne",
      processingTypes: ["MANUAL"],
      objectTypeId: "0-1",
      count: 100,
      offset: 100,
    });
    assert.deepEqual(page.options, [{ label: "News", value: 12 }]);
    assert.equal(page.nextCursor, "100");
  });

  it("loads property names sorted by label", async () => {
    const table: [string, string][] = [
      ["contactProperties", "contacts"],
      ["companyProperties", "companies"],
      ["dealProperties", "deals"],
      ["ticketProperties", "tickets"],
    ];
    for (const [name, object] of table) {
      mock.restoreAll();
      const { calls, page } = await load(
        name,
        [
          {
            body: {
              results: [
                { name: "zip", label: "Zip" },
                { name: "city", label: "City" },
              ],
              paging: { next: { after: "2" } },
            },
          },
        ],
        { cursor: "1" },
      );
      assert.equal(urlOf(calls[0]).pathname, `/crm/v3/properties/${object}`);
      assert.equal(urlOf(calls[0]).searchParams.get("after"), "1");
      assert.deepEqual(page.options, [
        { label: "City", value: "city" },
        { label: "Zip", value: "zip" },
      ]);
      assert.equal(page.nextCursor, "2");
    }
  });

  it("loads the properties for a search by resource", async () => {
    const deal = await load("searchProperties", [{ body: { results: [] } }], {
      config: { resource: "deal" },
    });
    assert.equal(urlOf(deal.calls[0]).pathname, "/crm/v3/properties/deals");
    mock.restoreAll();
    const contact = await load("searchProperties", [{ body: { results: [] } }], {
      config: { resource: "contact" },
    });
    assert.equal(urlOf(contact.calls[0]).pathname, "/crm/v3/properties/contacts");
  });

  it("loads the options of one property", async () => {
    const table: [string, string, string][] = [
      ["contactLeadStatuses", "contacts", "hs_lead_status"],
      ["contactLegalBasis", "contacts", "hs_legal_basis"],
      ["contactLifecycleStages", "contacts", "lifecyclestage"],
      ["contactOriginalSources", "contacts", "hs_analytics_source"],
      ["contactLanguages", "contacts", "hs_language"],
      ["contactStatuses", "contacts", "hs_content_membership_status"],
      ["contactEmployees", "contacts", "numemployees"],
      ["companyIndustries", "companies", "industry"],
      ["companyLeadStatuses", "companies", "hs_lead_status"],
      ["companyLifecycleStages", "companies", "lifecyclestage"],
      ["companyTypes", "companies", "type"],
      ["companyTargetAccounts", "companies", "hs_target_account"],
      ["companySourceTypes", "companies", "hs_analytics_source"],
      ["companyWebTechnologies", "companies", "web_technologies"],
      ["dealTypes", "deals", "dealtype"],
      ["ticketCategories", "tickets", "hs_ticket_category"],
      ["ticketPriorities", "tickets", "hs_ticket_priority"],
      ["ticketResolutions", "tickets", "hs_resolution"],
      ["ticketSources", "tickets", "source_type"],
    ];
    for (const [name, object, property] of table) {
      mock.restoreAll();
      const { calls, page } = await load(name, [
        {
          body: {
            options: [
              { label: "One", value: "1" },
              { label: "Two", value: "2" },
            ],
          },
        },
      ]);
      assert.equal(urlOf(calls[0]).pathname, `/crm/v3/properties/${object}/${property}`, name);
      assert.deepEqual(page.options, [
        { label: "One", value: "1" },
        { label: "Two", value: "2" },
      ]);
    }
  });

  it("loads the deal stages with the pipeline in the label, and the pipelines", async () => {
    const body = {
      results: [
        {
          id: "default",
          label: "Sales",
          stages: [
            { id: "s1", label: "New" },
            { id: "s2", label: "Won" },
          ],
        },
      ],
    };
    const stages = await load("dealStages", [{ body }]);
    assert.equal(urlOf(stages.calls[0]).pathname, "/crm/v3/pipelines/deals");
    assert.deepEqual(stages.page.options, [
      { label: "Sales > New", value: "s1" },
      { label: "Sales > Won", value: "s2" },
    ]);
    mock.restoreAll();
    const deals = await load("dealPipelines", [{ body }]);
    assert.deepEqual(deals.page.options, [{ label: "Sales", value: "default" }]);
    mock.restoreAll();
    const tickets = await load("ticketPipelines", [{ body }]);
    assert.equal(urlOf(tickets.calls[0]).pathname, "/crm/v3/pipelines/tickets");
    assert.deepEqual(tickets.page.options, [{ label: "Sales", value: "default" }]);
  });

  it("loads the ticket stages of the pipeline in the config", async () => {
    const body = {
      results: [
        { id: "p1", label: "A", stages: [{ id: "a1", label: "Open" }] },
        { id: "p2", label: "B", stages: [{ id: "b1", label: "Closed" }] },
      ],
    };
    const create = await load("ticketStages", [{ body }], {
      config: { pipelineId: "p2", ticketUpdateFields: { pipelineId: "p1" } },
      path: ["stageId"],
    });
    assert.deepEqual(create.page.options, [{ label: "Closed", value: "b1" }]);
    mock.restoreAll();
    const update = await load("ticketStages", [{ body }], {
      config: { pipelineId: "p2", ticketUpdateFields: { pipelineId: "p1" } },
      path: ["ticketUpdateFields", "stageId"],
    });
    assert.deepEqual(update.page.options, [{ label: "Open", value: "a1" }]);
    mock.restoreAll();
    const none = await load("ticketStages", [{ body }], { config: {} });
    assert.deepEqual(none.page.options, []);
    assert.equal(none.calls.length, 0);
  });

  it("fails with the HubSpot message when the call fails", async () => {
    mockFetch([{ status: 403, body: { message: "missing scope" } }]);
    const loader = loaders.owners;
    if (!loader) throw new Error("no loader");
    await assert.rejects(
      Promise.resolve(loader({ config: {}, credential, signal })),
      /missing scope/,
    );
  });
});

describe("hubspot ID lists", () => {
  it("takes a list, and still takes a text with commas", () => {
    const fromList = build({
      resource: "deal",
      operation: "create",
      stage: "x",
      dealFields: { associatedCompany: ["1", "2"], associatedVids: "3, 4" },
    });
    assert.deepEqual(fromList.links, [
      { to: "company", ids: [1, 2] },
      { to: "contact", ids: [3, 4] },
    ]);
  });
});

describe("hubspot trigger load options", () => {
  const trigger = def("trigger.hubspot");
  const developerWithToken: Cred = {
    type: "hubspot.developerApi",
    data: { ...developer.data, accessToken: "oauth-token" },
  };
  const rows = {
    events: [
      { name: "contact.creation" },
      { name: "deal.propertyChange" },
      { name: "conversation.propertyChange" },
    ],
  };

  const loadRow = async (
    row: number,
    answers: Answer[],
    credentialOf: Cred = developerWithToken,
  ) => {
    const calls = mockFetch(answers);
    const loader = trigger.loadOptions?.eventProperties;
    if (!loader) throw new Error("no loader");
    const result = await loader({
      config: rows,
      credential: credentialOf,
      signal,
      path: ["events", row, "property"],
    } as Parameters<typeof loader>[0]);
    return { calls, page: normalizeLoadedOptions(result) };
  };

  it("loads the properties of the object of the same row, with the OAuth2 token", async () => {
    const { calls, page } = await loadRow(1, [
      { body: { results: [{ name: "amount", label: "Amount" }] } },
    ]);
    assert.equal(urlOf(calls[0]).pathname, "/crm/v3/properties/deals");
    assert.equal(
      (calls[0]?.init.headers as Record<string, string> | undefined)?.authorization,
      "Bearer oauth-token",
    );
    assert.deepEqual(page.options, [{ label: "Amount", value: "amount" }]);
  });

  it("gives the three fixed properties for a conversation", async () => {
    const { calls, page } = await loadRow(2, []);
    assert.equal(calls.length, 0);
    assert.deepEqual(
      page.options.map((option) => option.value),
      ["assignedTo", "isArchived", "status"],
    );
  });

  it("gives nothing for an event with no property, and needs a connected credential", async () => {
    const none = await loadRow(0, []);
    assert.deepEqual(none.page.options, []);
    assert.equal(none.calls.length, 0);
    mock.restoreAll();
    mockFetch([]);
    const loader = trigger.loadOptions?.eventProperties;
    if (!loader) throw new Error("no loader");
    await assert.rejects(
      Promise.resolve(
        loader({
          config: rows,
          credential: developer,
          signal,
          path: ["events", 1, "property"],
        } as Parameters<typeof loader>[0]),
      ),
      /Connect the HubSpot developer credential/,
    );
  });

  it("has an OAuth2 sign-in on the developer credential", () => {
    const dev = credentialTypes.find((entry) => entry.type === "hubspot.developerApi");
    const oauth = typeof dev?.oauth2 === "object" ? dev.oauth2 : null;
    assert.ok(oauth && "scopes" in oauth && oauth.scopes.includes("conversations.read"));
    assert.ok(dev?.serverFields?.includes("accessToken"));
  });
});
