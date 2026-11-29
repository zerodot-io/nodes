// SPDX-License-Identifier: AGPL-3.0-only
import type { Call, ListSpec, QueryValue } from "./api";
import type { HubspotConfig } from "./config";
import {
  COMPANY_CREATE_FIELDS,
  COMPANY_UPDATE_FIELDS,
  CONTACT_FIELDS,
  DEAL_CREATE_FIELDS,
  DEAL_UPDATE_FIELDS,
  type FieldSpec,
  TICKET_CREATE_FIELDS,
  TICKET_UPDATE_FIELDS,
} from "./fields";

export type Built = {
  call: Call;
  /** Set for a list. The node reads the pages with it. */
  list?: ListSpec;
  /** Set for a delete. HubSpot gives no body, so the node answers with this ID. */
  deletedId?: string;
};

type Values = Record<string, unknown>;

const enc = encodeURIComponent;

const isSet = (value: unknown): boolean => value !== undefined && value !== null && value !== "";

/** A date text as milliseconds since 1970. */
export function toMs(value: unknown): number {
  const time = new Date(String(value)).getTime();
  if (Number.isNaN(time)) throw new Error(`"${String(value)}" is not a valid date`);
  return time;
}

/** The value of a field as HubSpot wants it. */
function fieldValue(spec: FieldSpec, value: unknown): unknown {
  switch (spec.kind) {
    case "numberText":
      return String(value);
    case "dateMs":
      return toMs(value);
    case "multi":
      return Array.isArray(value) ? value.join(";") : value;
    default:
      return value;
  }
}

/** The list `[{ name, value }]` or `[{ property, value }]` of the fields that are set. */
function propertyList(
  specs: readonly FieldSpec[],
  values: Values,
  nameKey: "name" | "property",
  first: { prop: string; value: unknown }[] = [],
): Record<string, unknown>[] {
  const list: Record<string, unknown>[] = first
    .filter((item) => isSet(item.value))
    .map((item) => ({ [nameKey]: item.prop, value: item.value }));
  for (const spec of specs) {
    const value = values[spec.key];
    if (isSet(value)) list.push({ [nameKey]: spec.prop, value: fieldValue(spec, value) });
  }
  const custom = values.customProperties;
  if (typeof custom === "object" && custom !== null) {
    for (const [key, value] of Object.entries(custom)) {
      list.push({ [nameKey]: key, value });
    }
  }
  return list;
}

/** IDs with commas between as numbers. */
export function idsOf(text: unknown, label = "ID"): number[] {
  if (Array.isArray(text)) return text.flatMap((item) => idsOf(item, label));
  if (typeof text === "number") return [text];
  if (typeof text !== "string") return [];
  return text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const id = Number(item);
      if (!Number.isFinite(id)) throw new Error(`"${item}" is not a valid ${label}`);
      return id;
    });
}

const need = (value: unknown, label: string): string => {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`The field "${label}" is empty`);
  }
  return value.trim();
};

const snake = (mode: unknown): string =>
  mode === "valueOnly" ? "value_only" : "value_and_history";

const asValues = (value: unknown): Values =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Values) : {};

const strings = (value: unknown): string[] | undefined =>
  Array.isArray(value) && value.length > 0 ? value.map(String) : undefined;

/** The query of the contact endpoints. They name the property list `property`. */
function contactQuery(options: Values): Record<string, QueryValue> {
  const query: Record<string, QueryValue> = {};
  if (isSet(options.formSubmissionMode))
    query.formSubmissionMode = String(options.formSubmissionMode);
  if (isSet(options.listMemberships)) query.showListMemberships = Boolean(options.listMemberships);
  const properties = strings(options.properties);
  if (properties) {
    query.property = properties;
    query.propertyMode = snake(options.propertyMode);
  }
  return query;
}

/** The query of the company endpoints. */
function companyQuery(options: Values): Record<string, QueryValue> {
  const query: Record<string, QueryValue> = {};
  if (isSet(options.includeMergeAudits))
    query.includeMergeAudits = Boolean(options.includeMergeAudits);
  if (isSet(options.since)) query.since = toMs(options.since);
  const properties = strings(options.properties);
  if (properties) {
    query.properties = properties;
    query.propertyMode = snake(options.propertyMode);
  }
  return query;
}

const MORE_FLAG = "flag" as const;

/** A search body for the CRM search API. At most 3 filter groups. */
export function searchBody(config: HubspotConfig): Record<string, unknown> {
  const options = asValues(config.searchOptions);
  const body: Record<string, unknown> = {
    sorts: [
      {
        propertyName: isSet(options.sortBy) ? options.sortBy : "createdate",
        direction: isSet(options.direction) ? options.direction : "DESCENDING",
      },
    ],
  };
  const groups = config.filterGroups.filter((group) => group.filters.length > 0);
  if (groups.length > 3) throw new Error("You can only have 3 filter groups");
  if (groups.length > 0) {
    body.filterGroups = groups.map((group) => ({
      filters: group.filters.map((filter) => {
        const needsValue =
          filter.operator !== "HAS_PROPERTY" && filter.operator !== "NOT_HAS_PROPERTY";
        return {
          propertyName: filter.propertyName,
          operator: filter.operator,
          ...(needsValue ? { value: filter.value ?? "" } : {}),
        };
      }),
    }));
  }
  const properties = strings(options.properties);
  if (properties) body.properties = properties;
  if (isSet(options.query)) body.query = options.query;
  return body;
}

const searchList: ListSpec = {
  itemsKey: "results",
  sizeParam: "limit",
  pageMax: 100,
  place: "body",
  cursors: [{ param: "after", from: "paging.next.after" }],
  more: "paging",
};

const offsetList = (itemsKey: string, sizeParam: "limit" | "count", pageMax: number): ListSpec => ({
  itemsKey,
  sizeParam,
  pageMax,
  place: "query",
  cursors: [{ param: "offset", from: "offset" }],
  more: MORE_FLAG,
});

/** The call to associate objects in a batch. HubSpot defines the category and the definition. */
export function associationCall(
  fromId: unknown,
  toIds: readonly number[],
  definitionId: number,
): Call {
  return {
    method: "PUT",
    path: "/crm-associations/v1/associations/create-batch",
    body: toIds.map((toObjectId) => ({
      fromObjectId: fromId,
      toObjectId,
      category: "HUBSPOT_DEFINED",
      definitionId,
    })),
  };
}

/** The call for the full profile of a contact. */
export function contactProfileCall(vid: unknown, properties: string[] | undefined): Call {
  return {
    method: "GET",
    path: `/contacts/v1/contact/vid/${enc(String(vid))}/profile`,
    query: properties ? { property: properties } : undefined,
  };
}

/** The ticket associations to make after a create or an update. */
export function ticketAssociationCalls(objectId: unknown, fields: Values): Call[] {
  const calls: Call[] = [];
  const companies = idsOf(fields.associatedCompanyIds, "company ID");
  if (companies.length > 0) calls.push(associationCall(objectId, companies, 26));
  const contacts = idsOf(fields.associatedContactIds, "contact ID");
  if (contacts.length > 0) calls.push(associationCall(objectId, contacts, 16));
  return calls;
}

const emails = (text: unknown): { email: string }[] =>
  typeof text === "string"
    ? text
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
        .map((email) => ({ email }))
    : [];

/** The metadata of an engagement, by type. */
export function engagementMetadata(type: string, config: HubspotConfig): Record<string, unknown> {
  const pick = (source: Values, keys: string[]): Record<string, unknown> =>
    Object.fromEntries(keys.filter((key) => isSet(source[key])).map((key) => [key, source[key]]));
  if (type === "email") {
    const meta = asValues(config.emailMetadata);
    return {
      from: {
        ...(isSet(meta.fromEmail) ? { email: meta.fromEmail } : {}),
        ...(isSet(meta.firstName) ? { firstName: meta.firstName } : {}),
        ...(isSet(meta.lastName) ? { lastName: meta.lastName } : {}),
      },
      to: emails(meta.toEmail),
      cc: emails(meta.cc),
      bcc: emails(meta.bcc),
      ...pick(meta, ["subject", "html"]),
    };
  }
  if (type === "task") {
    return pick(asValues(config.taskMetadata), ["body", "subject", "status", "forObjectType"]);
  }
  if (type === "meeting") {
    const meta = asValues(config.meetingMetadata);
    return {
      ...pick(meta, ["body"]),
      ...(isSet(meta.startTime) ? { startTime: toMs(meta.startTime) } : {}),
      ...(isSet(meta.endTime) ? { endTime: toMs(meta.endTime) } : {}),
      ...pick(meta, ["title", "internalMeetingNotes"]),
    };
  }
  return pick(asValues(config.callMetadata), [
    "toNumber",
    "fromNumber",
    "status",
    "durationMilliseconds",
    "recordingUrl",
    "body",
  ]);
}

/** The call of one operation. A node with several calls (a create with links) adds the others. */
export function buildRequest(config: HubspotConfig): Built {
  const { resource, operation } = config;
  const key = `${resource}.${operation}`;
  switch (key) {
    // CONTACT
    case "contact.upsert": {
      const fields = asValues(config.contactFields);
      return {
        call: {
          method: "POST",
          path: `/contacts/v1/contact/createOrUpdate/email/${enc(need(config.email, "email"))}`,
          body: { properties: propertyList(CONTACT_FIELDS, fields, "property") },
        },
      };
    }
    case "contact.get": {
      const id = need(config.contactId, "contactId");
      return {
        call: {
          method: "GET",
          path: `/contacts/v1/contact/vid/${enc(id)}/profile`,
          query: contactQuery(asValues(config.contactOptions)),
        },
      };
    }
    case "contact.getAll":
      return {
        call: {
          method: "GET",
          path: "/contacts/v1/lists/all/contacts/all",
          query: contactQuery(asValues(config.contactOptions)),
        },
        list: {
          itemsKey: "contacts",
          sizeParam: "count",
          pageMax: 100,
          place: "query",
          cursors: [{ param: "vidOffset", from: "vid-offset" }],
          more: MORE_FLAG,
        },
      };
    case "contact.getRecentlyCreatedUpdated":
      return {
        call: {
          method: "GET",
          path: "/contacts/v1/lists/recently_updated/contacts/recent",
          query: contactQuery(asValues(config.contactOptions)),
        },
        list: {
          itemsKey: "contacts",
          sizeParam: "count",
          pageMax: 100,
          place: "query",
          cursors: [
            { param: "vidOffset", from: "vid-offset" },
            { param: "timeOffset", from: "time-offset" },
          ],
          more: MORE_FLAG,
        },
      };
    case "contact.delete": {
      const id = need(config.contactId, "contactId");
      return {
        call: { method: "DELETE", path: `/contacts/v1/contact/vid/${enc(id)}` },
        deletedId: id,
      };
    }
    case "contact.search":
      return {
        call: { method: "POST", path: "/crm/v3/objects/contacts/search", body: searchBody(config) },
        list: searchList,
      };

    // CONTACT LIST
    case "contactList.add": {
      const listId = need(config.listId, "listId");
      const emailsOut: string[] = [];
      const vids: number[] = [];
      if (config.by === "id") vids.push(Number(need(config.id, "id")));
      else emailsOut.push(need(config.email, "email"));
      return {
        call: {
          method: "POST",
          path: `/contacts/v1/lists/${enc(listId)}/add`,
          body: { emails: emailsOut, vids },
        },
      };
    }
    case "contactList.remove": {
      const listId = need(config.listId, "listId");
      return {
        call: {
          method: "POST",
          path: `/contacts/v1/lists/${enc(listId)}/remove`,
          body: { vids: [Number(need(config.id, "id"))] },
        },
      };
    }

    // COMPANY
    case "company.create": {
      const fields = asValues(config.companyFields);
      return {
        call: {
          method: "POST",
          path: "/companies/v2/companies",
          body: {
            properties: propertyList(COMPANY_CREATE_FIELDS, fields, "name", [
              { prop: "name", value: need(config.name, "name") },
            ]),
          },
        },
      };
    }
    case "company.update": {
      const id = need(config.companyId, "companyId");
      const fields = asValues(config.companyUpdateFields);
      return {
        call: {
          method: "PUT",
          path: `/companies/v2/companies/${enc(id)}`,
          body: { properties: propertyList(COMPANY_UPDATE_FIELDS, fields, "name") },
        },
      };
    }
    case "company.get": {
      const id = need(config.companyId, "companyId");
      return {
        call: {
          method: "GET",
          path: `/companies/v2/companies/${enc(id)}`,
          query: companyQuery(asValues(config.companyGetOptions)),
        },
      };
    }
    case "company.getAll":
      return {
        call: {
          method: "GET",
          path: "/companies/v2/companies/paged",
          query: companyQuery(asValues(config.companyListOptions)),
        },
        list: offsetList("companies", "limit", 250),
      };
    case "company.getRecentlyCreatedUpdated":
      return {
        call: {
          method: "GET",
          path: "/companies/v2/companies/recent/modified",
          query: companyQuery(asValues(config.companyRecentOptions)),
        },
        list: offsetList("results", "count", 100),
      };
    case "company.searchByDomain": {
      const domain = need(config.domain, "domain").replace(/^https?:\/\//, "");
      const properties = strings(asValues(config.domainOptions).properties);
      return {
        call: {
          method: "POST",
          path: `/companies/v2/domains/${enc(domain)}/companies`,
          body: { requestOptions: properties ? { properties } : {} },
        },
        list: {
          itemsKey: "results",
          sizeParam: "limit",
          pageMax: 100,
          place: "body",
          cursors: [{ param: "offset", from: "offset" }],
          more: MORE_FLAG,
        },
      };
    }
    case "company.delete": {
      const id = need(config.companyId, "companyId");
      return {
        call: { method: "DELETE", path: `/crm/v3/objects/companies/${enc(id)}` },
        deletedId: id,
      };
    }

    // DEAL
    case "deal.create": {
      const fields = asValues(config.dealFields);
      const stage = need(config.stage, "stage");
      const associations: Record<string, number[]> = {};
      const companies = idsOf(fields.associatedCompany, "company ID");
      if (companies.length > 0) associations.associatedCompanyIds = companies;
      const vids = idsOf(fields.associatedVids, "contact ID");
      if (vids.length > 0) associations.associatedVids = vids;
      return {
        call: {
          method: "POST",
          path: "/deals/v1/deal",
          body: {
            properties: propertyList(DEAL_CREATE_FIELDS, fields, "name", [
              { prop: "dealstage", value: stage },
            ]),
            associations,
          },
        },
      };
    }
    case "deal.update": {
      const id = need(config.dealId, "dealId");
      const fields = asValues(config.dealUpdateFields);
      return {
        call: {
          method: "PUT",
          path: `/deals/v1/deal/${enc(id)}`,
          body: { properties: propertyList(DEAL_UPDATE_FIELDS, fields, "name") },
        },
      };
    }
    case "deal.get": {
      const id = need(config.dealId, "dealId");
      const options = asValues(config.dealGetOptions);
      const query: Record<string, QueryValue> = {};
      if (isSet(options.includePropertyVersions)) {
        query.includePropertyVersions = Boolean(options.includePropertyVersions);
      }
      const properties = strings(options.properties);
      if (properties) {
        query.properties = properties;
        // The deals API has no property mode. The history has its own list.
        if (options.propertyMode !== "valueOnly") query.propertiesWithHistory = properties;
      }
      return { call: { method: "GET", path: `/deals/v1/deal/${enc(id)}`, query } };
    }
    case "deal.getAll": {
      const options = asValues(config.dealListOptions);
      const query: Record<string, QueryValue> = {};
      if (isSet(options.includeAssociations)) {
        query.includeAssociations = Boolean(options.includeAssociations);
      }
      const properties = strings(options.properties);
      if (properties) query.properties = properties;
      const history = strings(options.propertiesWithHistory);
      if (history) query.propertiesWithHistory = history;
      return {
        call: { method: "GET", path: "/deals/v1/deal/paged", query },
        list: offsetList("deals", "limit", 250),
      };
    }
    case "deal.getRecentlyCreatedUpdated": {
      const options = asValues(config.dealRecentOptions);
      const query: Record<string, QueryValue> = {};
      if (isSet(options.since)) query.since = toMs(options.since);
      if (isSet(options.includePropertyVersions)) {
        query.includePropertyVersions = Boolean(options.includePropertyVersions);
      }
      return {
        call: { method: "GET", path: "/deals/v1/deal/recent/created", query },
        list: offsetList("results", "count", 100),
      };
    }
    case "deal.delete": {
      const id = need(config.dealId, "dealId");
      return {
        call: { method: "DELETE", path: `/deals/v1/deal/${enc(id)}` },
        deletedId: id,
      };
    }
    case "deal.search":
      return {
        call: { method: "POST", path: "/crm/v3/objects/deals/search", body: searchBody(config) },
        list: searchList,
      };

    // ENGAGEMENT
    case "engagement.create": {
      const type = need(config.type, "type");
      const metadata = engagementMetadata(type, config);
      const hasMetadata = Object.entries(metadata).some(([name, value]) => {
        if (name === "from") return Object.keys(value as object).length > 0;
        return Array.isArray(value) ? value.length > 0 : true;
      });
      if (!hasMetadata) throw new Error("At least one metadata field needs to set");
      const associations = asValues(config.associations);
      const engagement: Record<string, unknown> = { type: type.toUpperCase() };
      if (typeof associations.ownerId === "number" && associations.ownerId) {
        engagement.ownerId = associations.ownerId;
      }
      if (type === "task" && isSet(config.dueDate)) engagement.timestamp = toMs(config.dueDate);
      const links: Record<string, number[]> = {};
      for (const name of ["companyIds", "contactIds", "dealIds", "ticketIds"]) {
        const ids = idsOf(associations[name], name);
        if (ids.length > 0) links[name] = ids;
      }
      return {
        call: {
          method: "POST",
          path: "/engagements/v1/engagements",
          body: { engagement, metadata, associations: links },
        },
      };
    }
    case "engagement.get": {
      const id = need(config.engagementId, "engagementId");
      return { call: { method: "GET", path: `/engagements/v1/engagements/${enc(id)}` } };
    }
    case "engagement.delete": {
      const id = need(config.engagementId, "engagementId");
      return {
        call: { method: "DELETE", path: `/engagements/v1/engagements/${enc(id)}` },
        deletedId: id,
      };
    }
    case "engagement.getAll":
      return {
        call: { method: "GET", path: "/engagements/v1/engagements/paged" },
        list: offsetList("results", "limit", 250),
      };

    // TICKET
    case "ticket.create": {
      const fields = asValues(config.ticketFields);
      return {
        call: {
          method: "POST",
          path: "/crm-objects/v1/objects/tickets",
          body: propertyList(TICKET_CREATE_FIELDS, fields, "name", [
            { prop: "hs_pipeline", value: need(config.pipelineId, "pipelineId") },
            { prop: "hs_pipeline_stage", value: need(config.stageId, "stageId") },
            { prop: "subject", value: need(config.ticketName, "ticketName") },
          ]),
        },
      };
    }
    case "ticket.update": {
      const id = need(config.ticketId, "ticketId");
      const fields = asValues(config.ticketUpdateFields);
      return {
        call: {
          method: "PUT",
          path: `/crm-objects/v1/objects/tickets/${enc(id)}`,
          body: propertyList(TICKET_UPDATE_FIELDS, fields, "name"),
        },
      };
    }
    case "ticket.get": {
      const id = need(config.ticketId, "ticketId");
      const options = asValues(config.ticketGetOptions);
      const query: Record<string, QueryValue> = {};
      const properties = strings(options.properties);
      if (properties) query.properties = properties;
      const history = strings(options.propertiesWithHistory);
      if (history) query.propertiesWithHistory = history;
      if (isSet(options.includeDeleted)) query.includeDeleted = Boolean(options.includeDeleted);
      return {
        call: { method: "GET", path: `/crm-objects/v1/objects/tickets/${enc(id)}`, query },
      };
    }
    case "ticket.getAll": {
      const options = asValues(config.ticketListOptions);
      const query: Record<string, QueryValue> = {};
      const properties = strings(options.properties);
      if (properties) query.properties = properties;
      const history = strings(options.propertiesWithHistory);
      if (history) query.propertiesWithHistory = history;
      return {
        call: { method: "GET", path: "/crm-objects/v1/objects/tickets/paged", query },
        list: offsetList("objects", "limit", 100),
      };
    }
    case "ticket.delete": {
      const id = need(config.ticketId, "ticketId");
      return {
        call: { method: "DELETE", path: `/crm-objects/v1/objects/tickets/${enc(id)}` },
        deletedId: id,
      };
    }
    default:
      throw new Error(`"${operation}" is not an operation of "${resource}"`);
  }
}
