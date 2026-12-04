// SPDX-License-Identifier: AGPL-3.0-only
import type { PipedriveRequest } from "./api";
import type { PipedriveConfig } from "./config";

const text = (value: string | number | undefined): string | undefined => {
  if (value === undefined) return undefined;
  const trimmed = String(value).trim();
  return trimmed ? trimmed : undefined;
};

const need = (value: string | number | undefined, name: string, operation: string): string => {
  const trimmed = text(value);
  if (!trimmed) throw new Error(`Pipedrive ${operation} needs "${name}"`);
  return trimmed;
};

/** Pipedrive search returns at most 100 items per request. */
const searchLimit = (value: number, operation: string): number => {
  if (value > 100) throw new Error(`Pipedrive ${operation} allows "limit" up to 100`);
  return value;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const idPath = (value: string | number | undefined, operation: string): string =>
  encodeURIComponent(need(value, "id", operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const set = (body: Record<string, unknown>, key: string, value: unknown) => {
  if (value === undefined) return;
  if (typeof value === "string" && value.trim() === "") return;
  body[key] = value;
};

function dealBody(config: PipedriveConfig, operation: string): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (config.operation === "create") body.title = need(config.title, "title", operation);
  else set(body, "title", optionalString(config.title));
  set(body, "value", config.value);
  set(body, "currency", optionalString(config.currency));
  set(body, "status", config.status);
  set(body, "stage_id", config.stageId);
  set(body, "pipeline_id", config.pipelineId);
  set(body, "person_id", config.personId);
  set(body, "org_id", config.orgId);
  set(body, "owner_id", config.ownerId);
  set(body, "expected_close_date", optionalString(config.expectedCloseDate));
  return body;
}

function personBody(config: PipedriveConfig, operation: string): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (config.operation === "create") body.name = need(config.name, "name", operation);
  else set(body, "name", optionalString(config.name));
  set(body, "org_id", config.orgId);
  set(body, "owner_id", config.ownerId);
  const email = optionalString(config.email);
  const phone = optionalString(config.phone);
  if (email !== undefined) body.emails = [{ value: email, primary: true, label: "work" }];
  if (phone !== undefined) body.phones = [{ value: phone, primary: true, label: "work" }];
  return body;
}

function organizationBody(config: PipedriveConfig, operation: string): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (config.operation === "create") body.name = need(config.name, "name", operation);
  else set(body, "name", optionalString(config.name));
  set(body, "owner_id", config.ownerId);
  return body;
}

function activityBody(config: PipedriveConfig, operation: string): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (config.operation === "create") body.subject = need(config.subject, "subject", operation);
  else set(body, "subject", optionalString(config.subject));
  set(body, "type", optionalString(config.activityType));
  set(body, "owner_id", config.ownerId);
  set(body, "due_date", optionalString(config.dueDate));
  set(body, "due_time", optionalString(config.dueTime));
  set(body, "duration", optionalString(config.duration));
  if (config.done !== undefined) body.done = config.done;
  set(body, "deal_id", config.dealId);
  set(body, "person_id", config.personId);
  set(body, "org_id", config.orgId);
  set(body, "lead_id", optionalString(config.leadId));
  set(body, "note", optionalString(config.note));
  return body;
}

function noteBody(config: PipedriveConfig, operation: string): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (config.operation === "create") body.content = need(config.content, "content", operation);
  else set(body, "content", optionalString(config.content));
  set(body, "deal_id", config.dealId);
  set(body, "person_id", config.personId);
  set(body, "org_id", config.orgId);
  set(body, "lead_id", optionalString(config.leadId));
  set(body, "user_id", config.userId);
  if (config.pinnedToDealFlag !== undefined)
    body.pinned_to_deal_flag = config.pinnedToDealFlag ? 1 : 0;
  if (config.pinnedToPersonFlag !== undefined)
    body.pinned_to_person_flag = config.pinnedToPersonFlag ? 1 : 0;
  if (config.pinnedToOrganizationFlag !== undefined)
    body.pinned_to_organization_flag = config.pinnedToOrganizationFlag ? 1 : 0;
  if (config.pinnedToLeadFlag !== undefined)
    body.pinned_to_lead_flag = config.pinnedToLeadFlag ? 1 : 0;
  return body;
}

function leadBody(config: PipedriveConfig, operation: string): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (config.operation === "create") body.title = need(config.title, "title", operation);
  else set(body, "title", optionalString(config.title));
  set(body, "owner_id", config.ownerId);
  set(body, "person_id", config.personId);
  set(body, "organization_id", config.organizationId);
  set(body, "expected_close_date", optionalString(config.expectedCloseDate));
  if (config.valueAmount !== undefined || optionalString(config.valueCurrency) !== undefined) {
    body.value = {
      ...(config.valueAmount !== undefined ? { amount: config.valueAmount } : {}),
      ...(optionalString(config.valueCurrency) !== undefined
        ? { currency: optionalString(config.valueCurrency) }
        : {}),
    };
  }
  return body;
}

function listQuery(config: PipedriveConfig): Record<string, string | number | boolean | undefined> {
  const query: Record<string, string | number | boolean | undefined> = {};
  if (config.limit !== undefined) query.limit = config.limit;
  if (optionalString(config.cursor) !== undefined) query.cursor = optionalString(config.cursor);
  if (config.start !== undefined) query.start = config.start;
  // Resource-specific filters
  set(query, "owner_id", config.ownerId);
  set(query, "person_id", config.personId);
  set(query, "org_id", config.orgId);
  set(query, "organization_id", config.organizationId);
  set(query, "pipeline_id", config.pipelineId);
  set(query, "stage_id", config.stageId);
  set(query, "status", config.status);
  set(query, "deal_id", config.dealId);
  set(query, "lead_id", optionalString(config.leadId));
  set(query, "user_id", config.userId);
  return query;
}

/** The Pipedrive API request for one operation, without the network. */
export function buildRequest(config: PipedriveConfig): PipedriveRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "deal.create":
      return { method: "POST", path: "/api/v2/deals", body: dealBody(config, op) };
    case "deal.get":
      return { method: "GET", path: `/api/v2/deals/${idPath(config.id, op)}` };
    case "deal.getMany":
      return { method: "GET", path: "/api/v2/deals", query: listQuery(config) };
    case "deal.update":
      return {
        method: "PATCH",
        path: `/api/v2/deals/${idPath(config.id, op)}`,
        body: dealBody(config, op),
      };
    case "deal.delete":
      return { method: "DELETE", path: `/api/v2/deals/${idPath(config.id, op)}` };
    case "deal.search":
      return {
        method: "GET",
        path: "/api/v2/deals/search",
        query: { term: need(config.term, "term", op), limit: searchLimit(config.limit, op) },
      };

    case "person.create":
      return { method: "POST", path: "/api/v2/persons", body: personBody(config, op) };
    case "person.get":
      return { method: "GET", path: `/api/v2/persons/${idPath(config.id, op)}` };
    case "person.getMany":
      return { method: "GET", path: "/api/v2/persons", query: listQuery(config) };
    case "person.update":
      return {
        method: "PATCH",
        path: `/api/v2/persons/${idPath(config.id, op)}`,
        body: personBody(config, op),
      };
    case "person.delete":
      return { method: "DELETE", path: `/api/v2/persons/${idPath(config.id, op)}` };
    case "person.search":
      return {
        method: "GET",
        path: "/api/v2/persons/search",
        query: { term: need(config.term, "term", op), limit: searchLimit(config.limit, op) },
      };

    case "organization.create":
      return { method: "POST", path: "/api/v2/organizations", body: organizationBody(config, op) };
    case "organization.get":
      return { method: "GET", path: `/api/v2/organizations/${idPath(config.id, op)}` };
    case "organization.getMany":
      return { method: "GET", path: "/api/v2/organizations", query: listQuery(config) };
    case "organization.update":
      return {
        method: "PATCH",
        path: `/api/v2/organizations/${idPath(config.id, op)}`,
        body: organizationBody(config, op),
      };
    case "organization.delete":
      return { method: "DELETE", path: `/api/v2/organizations/${idPath(config.id, op)}` };
    case "organization.search":
      return {
        method: "GET",
        path: "/api/v2/organizations/search",
        query: { term: need(config.term, "term", op), limit: searchLimit(config.limit, op) },
      };

    case "activity.create":
      return { method: "POST", path: "/api/v2/activities", body: activityBody(config, op) };
    case "activity.get":
      return { method: "GET", path: `/api/v2/activities/${idPath(config.id, op)}` };
    case "activity.getMany":
      return { method: "GET", path: "/api/v2/activities", query: listQuery(config) };
    case "activity.update":
      return {
        method: "PATCH",
        path: `/api/v2/activities/${idPath(config.id, op)}`,
        body: activityBody(config, op),
      };
    case "activity.delete":
      return { method: "DELETE", path: `/api/v2/activities/${idPath(config.id, op)}` };

    case "note.create":
      return { method: "POST", path: "/api/v1/notes", body: noteBody(config, op) };
    case "note.get":
      return { method: "GET", path: `/api/v1/notes/${idPath(config.id, op)}` };
    case "note.getMany":
      return { method: "GET", path: "/api/v1/notes", query: listQuery(config) };
    case "note.update":
      return {
        method: "PUT",
        path: `/api/v1/notes/${idPath(config.id, op)}`,
        body: noteBody(config, op),
      };
    case "note.delete":
      return { method: "DELETE", path: `/api/v1/notes/${idPath(config.id, op)}` };

    case "lead.create":
      return { method: "POST", path: "/api/v1/leads", body: leadBody(config, op) };
    case "lead.get":
      return { method: "GET", path: `/api/v1/leads/${idPath(config.id, op)}` };
    case "lead.getMany":
      return { method: "GET", path: "/api/v1/leads", query: listQuery(config) };
    case "lead.update":
      return {
        method: "PATCH",
        path: `/api/v1/leads/${idPath(config.id, op)}`,
        body: leadBody(config, op),
      };
    case "lead.delete":
      return { method: "DELETE", path: `/api/v1/leads/${idPath(config.id, op)}` };
    case "lead.search":
      return {
        method: "GET",
        path: "/api/v2/leads/search",
        query: { term: need(config.term, "term", op), limit: searchLimit(config.limit, op) },
      };
  }

  throw new Error(`Unknown Pipedrive operation "${op}"`);
}
