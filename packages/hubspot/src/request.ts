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

/** The object type IDs of the CRM. The associations API takes them. */
export const OBJECT_TYPE_ID = {
  contact: "0-1",
  company: "0-2",
  deal: "0-3",
  ticket: "0-5",
  call: "0-48",
  email: "0-49",
  meeting: "0-47",
  task: "0-27",
} as const;
export type ObjectType = keyof typeof OBJECT_TYPE_ID;

/** The path word of each object type in `/crm/v3/objects/{word}`. */
const PLURAL: Record<ObjectType, string> = {
  contact: "contacts",
  company: "companies",
  deal: "deals",
  ticket: "tickets",
  call: "calls",
  email: "emails",
  meeting: "meetings",
  task: "tasks",
};

/** A link to make after a call: each ID in `ids` joins the new record. */
export type Link = { to: ObjectType; ids: number[] };

export type Built = {
  call: Call;
  /** Set for a list. The node reads the pages with it. */
  list?: ListSpec;
  /** Set for a delete. HubSpot gives no body, so the node answers with this ID. */
  deletedId?: string;
  /** The type of the record that the call makes or changes. The links start from it. */
  from?: ObjectType;
  /** Links to make after the call, with the default association of HubSpot. */
  links?: Link[];
  /** Try the call as it is. On a 404, try again with `archived=true` to find a deleted record. */
  archivedFallback?: boolean;
  /** Set when the call needs the ID of a contact. The node finds it by this email address first. */
  emailLookup?: string;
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
function fieldValue(spec: FieldSpec, value: unknown): string {
  switch (spec.kind) {
    case "dateMs":
      return String(toMs(value));
    case "multi":
      return Array.isArray(value) ? value.join(";") : String(value);
    default:
      return String(value);
  }
}

/** The properties object of the CRM API. HubSpot wants text values. */
function propertyMap(
  specs: readonly FieldSpec[],
  values: Values,
  first: Record<string, unknown> = {},
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const [prop, value] of Object.entries(first)) {
    if (isSet(value)) map[prop] = String(value);
  }
  for (const spec of specs) {
    const value = values[spec.key];
    if (isSet(value)) map[spec.prop] = fieldValue(spec, value);
  }
  const custom = values.customProperties;
  if (typeof custom === "object" && custom !== null) {
    for (const [key, value] of Object.entries(custom)) map[key] = String(value);
  }
  return map;
}

/** IDs with commas between as numbers. */
export function idsOf(text: unknown, label = "ID"): number[] {
  if (Array.isArray(text)) return text.flatMap((item) => idsOf(item, label));
  if (typeof text === "number") {
    if (!Number.isInteger(text) || text < 0) throw new Error(`"${text}" is not a valid ${label}`);
    return [text];
  }
  if (typeof text !== "string") return [];
  return text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      if (!/^\d+$/.test(item)) throw new Error(`"${item}" is not a valid ${label}`);
      return Number(item);
    });
}

/** One numeric ID. */
function oneId(value: unknown, label: string): number {
  const ids = idsOf(value, label);
  if (ids.length !== 1 || ids[0] === undefined)
    throw new Error(`The field "${label}" needs one ID`);
  return ids[0];
}

const need = (value: unknown, label: string): string => {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`The field "${label}" is empty`);
  }
  return value.trim();
};

const asValues = (value: unknown): Values =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Values) : {};

const strings = (value: unknown): string[] | undefined =>
  Array.isArray(value) && value.length > 0 ? value.map(String) : undefined;

/**
 * The property query of the object APIs. A property mode of "value and history" also asks for the
 * history of the same properties. `withHistory` is true when the user asks for versions.
 */
function propertyQuery(options: Values, withHistory = false): Record<string, QueryValue> {
  const query: Record<string, QueryValue> = {};
  const properties = strings(options.properties);
  if (properties) {
    query.properties = properties.join(",");
    const history = strings(options.propertiesWithHistory);
    if (history) query.propertiesWithHistory = history.join(",");
    else if (withHistory || options.propertyMode === "valueAndHistory") {
      query.propertiesWithHistory = properties.join(",");
    }
  } else {
    const history = strings(options.propertiesWithHistory);
    if (history) query.propertiesWithHistory = history.join(",");
  }
  return query;
}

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

/** The search API gives at most 10000 results for one search. */
export const SEARCH_MAX_RESULTS = 10_000;

/** A list of the CRM API: `limit` (at most 100) and `after`. */
const pagedList = (place: "query" | "body", pageMax = 100, maxResults?: number): ListSpec => ({
  itemsKey: "results",
  sizeParam: "limit",
  pageMax,
  ...(maxResults === undefined ? {} : { maxResults }),
  place,
  cursors: [{ param: "after", from: "paging.next.after" }],
  more: "paging",
});

/** The call of the default association between two records. */
export function associationCall(
  from: ObjectType,
  fromId: unknown,
  to: ObjectType,
  toId: number,
): Call {
  return {
    method: "PUT",
    path: `/crm/v4/objects/${OBJECT_TYPE_ID[from]}/${enc(String(fromId))}/associations/default/${OBJECT_TYPE_ID[to]}/${toId}`,
  };
}

/** The calls of the links of a built request, for the ID of the new record. */
export function linkCalls(from: ObjectType, fromId: unknown, links: readonly Link[]): Call[] {
  return links.flatMap((link) => link.ids.map((id) => associationCall(from, fromId, link.to, id)));
}

/** The call for the full record of a contact. */
export function contactReadCall(id: unknown, properties: string[] | undefined): Call {
  return {
    method: "GET",
    path: `/crm/v3/objects/contacts/${enc(String(id))}`,
    query: properties ? { properties: properties.join(",") } : undefined,
  };
}

/** The call that finds a contact by its email address. */
export function contactLookupCall(email: string): Call {
  return {
    method: "GET",
    path: `/crm/v3/objects/contacts/${enc(email)}`,
    query: { idProperty: "email" },
  };
}

/** The call that adds records to a list, or removes them. The records must be in a static list. */
export function membershipCall(listId: number, action: "add" | "remove", ids: number[]): Call {
  return {
    method: "PUT",
    path: `/crm/v3/lists/${listId}/memberships/${action}`,
    body: ids.map(String),
  };
}

const emails = (text: unknown): { email: string }[] =>
  typeof text === "string"
    ? text
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
        .map((email) => ({ email }))
    : [];

const ACTIVITY_TYPES = ["call", "email", "meeting", "task"] as const;
type ActivityType = (typeof ACTIVITY_TYPES)[number];

const activityType = (value: unknown): ActivityType => {
  const type = need(value, "type");
  if (!(ACTIVITY_TYPES as readonly string[]).includes(type)) {
    throw new Error(`"${type}" is not an engagement type`);
  }
  return type as ActivityType;
};

const setIf = (target: Record<string, string>, prop: string, value: unknown) => {
  if (isSet(value)) target[prop] = String(value);
};

/** The properties of an engagement, by type. `now` gives the time of a call or an email. */
export function engagementProperties(
  type: ActivityType,
  config: HubspotConfig,
  now: Date,
): Record<string, string> {
  const props: Record<string, string> = {};
  if (type === "email") {
    const meta = asValues(config.emailMetadata);
    props.hs_timestamp = now.toISOString();
    props.hs_email_direction = "EMAIL";
    setIf(props, "hs_email_subject", meta.subject);
    setIf(props, "hs_email_html", meta.html);
    const from: Record<string, unknown> = {};
    if (isSet(meta.fromEmail)) from.email = meta.fromEmail;
    if (isSet(meta.firstName)) from.firstName = meta.firstName;
    if (isSet(meta.lastName)) from.lastName = meta.lastName;
    const to = emails(meta.toEmail);
    const cc = emails(meta.cc);
    const bcc = emails(meta.bcc);
    if (Object.keys(from).length > 0 || to.length > 0 || cc.length > 0 || bcc.length > 0) {
      props.hs_email_headers = JSON.stringify({ from, to, cc, bcc });
    }
  } else if (type === "task") {
    const meta = asValues(config.taskMetadata);
    props.hs_timestamp = isSet(config.dueDate) ? String(toMs(config.dueDate)) : now.toISOString();
    setIf(props, "hs_task_subject", meta.subject);
    setIf(props, "hs_task_body", meta.body);
    setIf(props, "hs_task_status", meta.status);
  } else if (type === "meeting") {
    const meta = asValues(config.meetingMetadata);
    const start = isSet(meta.startTime) ? String(toMs(meta.startTime)) : undefined;
    props.hs_timestamp = start ?? now.toISOString();
    if (start) props.hs_meeting_start_time = start;
    if (isSet(meta.endTime)) props.hs_meeting_end_time = String(toMs(meta.endTime));
    setIf(props, "hs_meeting_title", meta.title);
    setIf(props, "hs_meeting_body", meta.body);
    setIf(props, "hs_internal_meeting_notes", meta.internalMeetingNotes);
  } else {
    const meta = asValues(config.callMetadata);
    props.hs_timestamp = now.toISOString();
    setIf(props, "hs_call_to_number", meta.toNumber);
    setIf(props, "hs_call_from_number", meta.fromNumber);
    setIf(props, "hs_call_status", meta.status);
    setIf(props, "hs_call_duration", meta.durationMilliseconds);
    setIf(props, "hs_call_recording_url", meta.recordingUrl);
    setIf(props, "hs_call_body", meta.body);
  }
  return props;
}

/** Does the metadata of the type have at least one value? */
function hasMetadata(type: ActivityType, config: HubspotConfig): boolean {
  const meta = asValues(
    type === "email"
      ? config.emailMetadata
      : type === "task"
        ? config.taskMetadata
        : type === "meeting"
          ? config.meetingMetadata
          : config.callMetadata,
  );
  return Object.values(meta).some(isSet);
}

/** A search for the objects that changed last. `since` limits the time. */
function recentSearch(
  sortBy: string,
  since: unknown,
  properties: string[] | undefined,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    sorts: [{ propertyName: sortBy, direction: "DESCENDING" }],
  };
  if (isSet(since)) {
    body.filterGroups = [
      { filters: [{ propertyName: sortBy, operator: "GTE", value: String(toMs(since)) }] },
    ];
  }
  if (properties) body.properties = properties;
  return body;
}

const objectPath = (type: ObjectType, id?: string) =>
  `/crm/v3/objects/${PLURAL[type]}${id === undefined ? "" : `/${enc(id)}`}`;

const remove = (type: ObjectType, id: string): Built => ({
  call: { method: "DELETE", path: objectPath(type, id) },
  deletedId: id,
});

const list = (type: ObjectType, query: Record<string, QueryValue> = {}): Built => ({
  call: { method: "GET", path: objectPath(type), query },
  // HubSpot allows at most 50 for each page when the answer has the history of properties.
  list: pagedList("query", query.propertiesWithHistory ? 50 : 100),
});

const search = (type: ObjectType, body: Record<string, unknown>): Built => ({
  call: { method: "POST", path: `${objectPath(type)}/search`, body },
  list: pagedList("body", 100, SEARCH_MAX_RESULTS),
});

/** The call of one operation. A node with several calls (a create with links) adds the others. */
export function buildRequest(config: HubspotConfig, now: Date = new Date()): Built {
  const { resource, operation } = config;
  const key = `${resource}.${operation}`;
  switch (key) {
    // CONTACT
    case "contact.upsert": {
      const fields = asValues(config.contactFields);
      const companies = idsOf(fields.associatedCompanyId, "company ID");
      return {
        call: {
          method: "POST",
          path: "/crm/v3/objects/contacts/batch/upsert",
          body: {
            inputs: [
              {
                id: need(config.email, "email"),
                idProperty: "email",
                properties: propertyMap(CONTACT_FIELDS, fields),
              },
            ],
          },
        },
        from: "contact",
        links: companies.length > 0 ? [{ to: "company", ids: companies }] : [],
      };
    }
    case "contact.get": {
      const id = need(config.contactId, "contactId");
      return {
        call: {
          method: "GET",
          path: objectPath("contact", id),
          query: propertyQuery(asValues(config.contactOptions)),
        },
      };
    }
    case "contact.getAll":
      return list("contact", propertyQuery(asValues(config.contactOptions)));
    case "contact.getRecentlyCreatedUpdated":
      return search(
        "contact",
        recentSearch(
          "lastmodifieddate",
          undefined,
          strings(asValues(config.contactOptions).properties),
        ),
      );
    case "contact.delete":
      return remove("contact", need(config.contactId, "contactId"));
    case "contact.search":
      return search("contact", searchBody(config));

    // CONTACT LIST
    case "contactList.add": {
      const listId = oneId(config.listId, "listId");
      if (config.by === "id") {
        return { call: membershipCall(listId, "add", [oneId(config.id, "id")]) };
      }
      return {
        call: membershipCall(listId, "add", []),
        emailLookup: need(config.email, "email"),
      };
    }
    case "contactList.remove":
      return {
        call: membershipCall(oneId(config.listId, "listId"), "remove", [oneId(config.id, "id")]),
      };

    // COMPANY
    case "company.create":
      return {
        call: {
          method: "POST",
          path: objectPath("company"),
          body: {
            properties: propertyMap(COMPANY_CREATE_FIELDS, asValues(config.companyFields), {
              name: need(config.name, "name"),
            }),
          },
        },
      };
    case "company.update":
      return {
        call: {
          method: "PATCH",
          path: objectPath("company", need(config.companyId, "companyId")),
          body: {
            properties: propertyMap(COMPANY_UPDATE_FIELDS, asValues(config.companyUpdateFields)),
          },
        },
      };
    case "company.get":
      return {
        call: {
          method: "GET",
          path: objectPath("company", need(config.companyId, "companyId")),
          query: propertyQuery(asValues(config.companyGetOptions)),
        },
      };
    case "company.getAll":
      return list("company", propertyQuery(asValues(config.companyListOptions)));
    case "company.getRecentlyCreatedUpdated": {
      const options = asValues(config.companyRecentOptions);
      return search(
        "company",
        recentSearch("hs_lastmodifieddate", options.since, strings(options.properties)),
      );
    }
    case "company.searchByDomain": {
      const domain = need(config.domain, "domain").replace(/^https?:\/\//, "");
      const properties = strings(asValues(config.domainOptions).properties);
      return search("company", {
        filterGroups: [{ filters: [{ propertyName: "domain", operator: "EQ", value: domain }] }],
        ...(properties ? { properties } : {}),
      });
    }
    case "company.delete":
      return remove("company", need(config.companyId, "companyId"));

    // DEAL
    case "deal.create": {
      const fields = asValues(config.dealFields);
      const links: Link[] = [];
      const companies = idsOf(fields.associatedCompany, "company ID");
      if (companies.length > 0) links.push({ to: "company", ids: companies });
      const vids = idsOf(fields.associatedVids, "contact ID");
      if (vids.length > 0) links.push({ to: "contact", ids: vids });
      return {
        call: {
          method: "POST",
          path: objectPath("deal"),
          body: {
            properties: propertyMap(DEAL_CREATE_FIELDS, fields, {
              dealstage: need(config.stage, "stage"),
            }),
          },
        },
        from: "deal",
        links,
      };
    }
    case "deal.update":
      return {
        call: {
          method: "PATCH",
          path: objectPath("deal", need(config.dealId, "dealId")),
          body: {
            properties: propertyMap(DEAL_UPDATE_FIELDS, asValues(config.dealUpdateFields)),
          },
        },
      };
    case "deal.get": {
      const options = asValues(config.dealGetOptions);
      return {
        call: {
          method: "GET",
          path: objectPath("deal", need(config.dealId, "dealId")),
          query: propertyQuery(options, options.includePropertyVersions === true),
        },
      };
    }
    case "deal.getAll": {
      const options = asValues(config.dealListOptions);
      const query = propertyQuery(options);
      if (options.includeAssociations === true) query.associations = "contacts,companies";
      return list("deal", query);
    }
    case "deal.getRecentlyCreatedUpdated": {
      const options = asValues(config.dealRecentOptions);
      return search("deal", recentSearch("createdate", options.since, undefined));
    }
    case "deal.delete":
      return remove("deal", need(config.dealId, "dealId"));
    case "deal.search":
      return search("deal", searchBody(config));

    // ENGAGEMENT
    case "engagement.create": {
      const type = activityType(config.type);
      if (!hasMetadata(type, config)) throw new Error("At least one metadata field needs to set");
      const associations = asValues(config.associations);
      const properties = engagementProperties(type, config, now);
      if (typeof associations.ownerId === "number" && associations.ownerId) {
        properties.hubspot_owner_id = String(associations.ownerId);
      }
      const links: Link[] = [];
      const targets = [
        ["companyIds", "company"],
        ["contactIds", "contact"],
        ["dealIds", "deal"],
        ["ticketIds", "ticket"],
      ] as const;
      for (const [name, to] of targets) {
        const ids = idsOf(associations[name], name);
        if (ids.length > 0) links.push({ to, ids });
      }
      return {
        call: { method: "POST", path: objectPath(type), body: { properties } },
        from: type,
        links,
      };
    }
    case "engagement.get":
      return {
        call: {
          method: "GET",
          path: objectPath(activityType(config.type), need(config.engagementId, "engagementId")),
        },
      };
    case "engagement.delete":
      return remove(activityType(config.type), need(config.engagementId, "engagementId"));
    case "engagement.getAll":
      return list(activityType(config.type));

    // TICKET
    case "ticket.create": {
      const fields = asValues(config.ticketFields);
      const links: Link[] = [];
      const companies = idsOf(fields.associatedCompanyIds, "company ID");
      if (companies.length > 0) links.push({ to: "company", ids: companies });
      const contacts = idsOf(fields.associatedContactIds, "contact ID");
      if (contacts.length > 0) links.push({ to: "contact", ids: contacts });
      return {
        call: {
          method: "POST",
          path: objectPath("ticket"),
          body: {
            properties: propertyMap(TICKET_CREATE_FIELDS, fields, {
              hs_pipeline: need(config.pipelineId, "pipelineId"),
              hs_pipeline_stage: need(config.stageId, "stageId"),
              subject: need(config.ticketName, "ticketName"),
            }),
          },
        },
        from: "ticket",
        links,
      };
    }
    case "ticket.update": {
      const fields = asValues(config.ticketUpdateFields);
      const links: Link[] = [];
      const companies = idsOf(fields.associatedCompanyIds, "company ID");
      if (companies.length > 0) links.push({ to: "company", ids: companies });
      const contacts = idsOf(fields.associatedContactIds, "contact ID");
      if (contacts.length > 0) links.push({ to: "contact", ids: contacts });
      return {
        call: {
          method: "PATCH",
          path: objectPath("ticket", need(config.ticketId, "ticketId")),
          body: { properties: propertyMap(TICKET_UPDATE_FIELDS, fields) },
        },
        from: "ticket",
        links,
      };
    }
    case "ticket.get": {
      const options = asValues(config.ticketGetOptions);
      const query = propertyQuery(options);
      return {
        call: {
          method: "GET",
          path: objectPath("ticket", need(config.ticketId, "ticketId")),
          query,
        },
        archivedFallback: options.includeDeleted === true,
      };
    }
    case "ticket.getAll":
      return list("ticket", propertyQuery(asValues(config.ticketListOptions)));
    case "ticket.delete":
      return remove("ticket", need(config.ticketId, "ticketId"));
    default:
      throw new Error(`"${operation}" is not an operation of "${resource}"`);
  }
}
