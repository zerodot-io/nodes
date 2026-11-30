// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import {
  callHubspot,
  callHubspotList,
  HUBSPOT_OAUTH2_CREDENTIAL,
  HUBSPOT_TOKEN_CREDENTIAL,
  HubspotError,
  hubspotAccess,
} from "./api";
import { hubspotConfig } from "./config";
import { HUBSPOT_ICON } from "./icon";
import { hubspotLoaders } from "./load";
import { buildRequest, contactLookupCall, contactReadCall, linkCalls } from "./request";

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

export default defineNode({
  type: "hubspot.api",
  label: "HubSpot",
  description: "Manage contacts, companies, deals, tickets, engagements, and lists with HubSpot",
  category: "integration",
  app: "HubSpot",
  // The names of the actions of the HubSpot node.
  actions: [
    { label: "Create a company", config: { resource: "company", operation: "create" } },
    { label: "Delete a company", config: { resource: "company", operation: "delete" } },
    { label: "Get a company", config: { resource: "company", operation: "get" } },
    { label: "Get many companies", config: { resource: "company", operation: "getAll" } },
    {
      label: "Get recently created or updated companies",
      config: { resource: "company", operation: "getRecentlyCreatedUpdated" },
    },
    {
      label: "Search companies by domain",
      config: { resource: "company", operation: "searchByDomain" },
    },
    { label: "Update a company", config: { resource: "company", operation: "update" } },
    { label: "Create or update a contact", config: { resource: "contact", operation: "upsert" } },
    { label: "Delete a contact", config: { resource: "contact", operation: "delete" } },
    { label: "Get a contact", config: { resource: "contact", operation: "get" } },
    { label: "Get many contacts", config: { resource: "contact", operation: "getAll" } },
    {
      label: "Get recently created or updated contacts",
      config: { resource: "contact", operation: "getRecentlyCreatedUpdated" },
    },
    { label: "Search contacts", config: { resource: "contact", operation: "search" } },
    { label: "Add a contact to a list", config: { resource: "contactList", operation: "add" } },
    {
      label: "Remove a contact from a list",
      config: { resource: "contactList", operation: "remove" },
    },
    { label: "Create a deal", config: { resource: "deal", operation: "create" } },
    { label: "Delete a deal", config: { resource: "deal", operation: "delete" } },
    { label: "Get a deal", config: { resource: "deal", operation: "get" } },
    { label: "Get many deals", config: { resource: "deal", operation: "getAll" } },
    {
      label: "Get recently created or updated deals",
      config: { resource: "deal", operation: "getRecentlyCreatedUpdated" },
    },
    { label: "Search deals", config: { resource: "deal", operation: "search" } },
    { label: "Update a deal", config: { resource: "deal", operation: "update" } },
    { label: "Create an engagement", config: { resource: "engagement", operation: "create" } },
    { label: "Delete an engagement", config: { resource: "engagement", operation: "delete" } },
    { label: "Get an engagement", config: { resource: "engagement", operation: "get" } },
    { label: "Get many engagements", config: { resource: "engagement", operation: "getAll" } },
    { label: "Create a ticket", config: { resource: "ticket", operation: "create" } },
    { label: "Delete a ticket", config: { resource: "ticket", operation: "delete" } },
    { label: "Get a ticket", config: { resource: "ticket", operation: "get" } },
    { label: "Get many tickets", config: { resource: "ticket", operation: "getAll" } },
    { label: "Update a ticket", config: { resource: "ticket", operation: "update" } },
  ],
  icon: "UserGroupIcon",
  iconUrl: HUBSPOT_ICON,
  config: hubspotConfig,
  loadOptions: hubspotLoaders,
  defaultConfig: {
    authentication: "appToken",
    resource: "contact",
    operation: "upsert",
    by: "email",
    contactFields: {},
    upsertOptions: {},
    contactOptions: {},
    filterGroups: [],
    searchOptions: {},
    companyFields: {},
    companyUpdateFields: {},
    companyGetOptions: {},
    companyListOptions: {},
    companyRecentOptions: {},
    domainOptions: {},
    dealFields: {},
    dealUpdateFields: {},
    dealGetOptions: {},
    dealListOptions: {},
    dealRecentOptions: {},
    taskMetadata: {},
    emailMetadata: {},
    meetingMetadata: {},
    callMetadata: {},
    associations: {},
    ticketFields: {},
    ticketUpdateFields: {},
    ticketGetOptions: {},
    ticketListOptions: {},
    returnAll: false,
    limit: 100,
    timeoutMs: 30_000,
  },
  credentialTypes: [HUBSPOT_TOKEN_CREDENTIAL, HUBSPOT_OAUTH2_CREDENTIAL],
  // The Authentication field says which credential type the user picks.
  credentialRules: {
    [HUBSPOT_TOKEN_CREDENTIAL]: { showWhen: { authentication: ["appToken"] } },
    [HUBSPOT_OAUTH2_CREDENTIAL]: { showWhen: { authentication: ["oAuth2"] } },
  },
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${config.operation}: ${String(config.resource ?? "contact")}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = hubspotAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.list) {
      const items = await callHubspotList(
        access,
        request.call,
        request.list,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    let call = request.call;
    if (request.emailLookup !== undefined) {
      const found = asRecord(
        await callHubspot(access, contactLookupCall(request.emailLookup), options),
      );
      if (typeof found.id !== "string" && typeof found.id !== "number") {
        throw new Error(`HubSpot did not find a contact with the email "${request.emailLookup}"`);
      }
      call = { ...call, body: [String(found.id)] };
    }

    let answer: unknown;
    try {
      answer = await callHubspot(access, call, options);
    } catch (error) {
      // Active records first. A deleted (archived) record needs `archived=true`.
      if (!(request.archivedFallback && error instanceof HubspotError && error.status === 404)) {
        throw error;
      }
      answer = await callHubspot(
        access,
        { ...call, query: { ...call.query, archived: true } },
        options,
      );
    }

    if (request.deletedId !== undefined) {
      return {
        port: "out",
        data: answer ?? { vid: request.deletedId, deleted: true },
      };
    }

    let result = asRecord(answer);
    if (config.resource === "contact" && config.operation === "upsert") {
      // The batch answer has one result for the one email address.
      const first = Array.isArray(result.results) ? result.results[0] : undefined;
      if (first === undefined) {
        const failed = Array.isArray(result.errors) ? asRecord(result.errors[0]) : {};
        const reason = typeof failed.message === "string" ? failed.message : "no result";
        throw new Error(`HubSpot did not upsert the contact: ${reason}`);
      }
      result = asRecord(first);
      if (result.id === undefined) throw new Error("HubSpot did not give the ID of the contact");
    }

    if (request.from && request.links && request.links.length > 0) {
      for (const link of linkCalls(request.from, result.id, request.links)) {
        await callHubspot(access, link, options);
      }
    }

    if (config.resource === "contact" && config.operation === "upsert") {
      if (!asRecord(config.upsertOptions).resolveData) {
        const fields = asRecord(config.contactFields);
        const properties = Array.isArray(fields.properties)
          ? fields.properties.map(String)
          : undefined;
        const profile = asRecord(
          await callHubspot(
            access,
            contactReadCall(result.id, properties?.length ? properties : undefined),
            options,
          ),
        );
        return { port: "out", data: { ...profile, isNew: result.new === true } };
      }
      return { port: "out", data: { ...result, isNew: result.new === true } };
    }

    // An answer with no body says that the call worked.
    return { port: "out", data: answer ?? { success: true } };
  },
});
